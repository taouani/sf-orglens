/**
 * The check of a name of Apex against what the snapshot knows of objects (decision record 0087).
 *
 * The files of the snapshot come first: the model of objects (`model.ts`) knows the objects and fields they define,
 * the relationships their lookups name and the short lists of what every org has. A snapshot of an org holds the
 * descriptions of its objects as well (decision record 0080), which add the fields and relationships of Salesforce
 * and of packages that no file defines.
 *
 * Each answer says whether the name was checked. A name that a file or a description defines keeps the tier of its
 * syntax, and so does an object that every org has or that the org lists by a custom name. An object that only the
 * list of the org knows by a name without a suffix is `probable`, since Salesforce has classes of some such names
 * (decision record 0168). The lookup field behind a child relationship is defined by the description of the parent
 * object, which names it, also where the org did not describe the child object. A field of Salesforce or of a package
 * that nothing checks is `external` and `probable`, as in a repository, also of an object the org did not describe:
 * the short lists say only that such a name is a field and not a child relationship. A name that an object the org
 * described lacks, and that no file defines, is `unresolved`: the org does not know it, or the user who took the
 * snapshot cannot see it.
 *
 * The model of the standard objects that the engine ships comes last (decision record 0187): of an object no
 * description of the org describes, a field the model holds is checked where no file defines it, its relationships lead
 * where the model says they lead with one object, and to the one the short lists take where the model names it among
 * several (`Relationship.guessed`), and its child relationships are those the model names. The model never denies: a
 * name it lacks is as it would be without it, and its objects are as those an org lists (`ObjectModel.listedOnly`).
 *
 * The schema also holds what records of custom metadata types and field sets of the snapshot say (decision record
 * 0092): the texts of each record, and the fields of each field set, which the code can read as names.
 */
import { buildKey, foldName } from '../core/keys.ts';
import type { ObjectDescription } from '../sources/describe.ts';
import type { Condition } from './apex-syntax.ts';
import { isPlain, loosely } from './apex-texts.ts';
import {
  holdsText,
  isDefined,
  isListedField,
  lookupFieldOf,
  standardLookupField,
  type FieldFacts,
  type FieldOn,
  type ObjectModel,
  type Target,
} from './model.ts';

/** A name as the check found it. */
export interface Checked {
  readonly target: Target;
  /**
   * A file, a description or the model of the standard objects defines it, or it is an object every org has: it keeps
   * the tier of its syntax.
   */
  readonly checked: boolean;
  /** It is what it is named as: it is checked, or the short lists name it as a field. */
  readonly known: boolean;
  /** The org described the object, and neither the description nor a file defines the name. */
  readonly notDescribed: boolean;
  /** Where the description lacks the name: the name of the field it lacks, also behind a relationship. */
  readonly lacks?: string;
}

/** A relationship of a record: the lookup field behind it, and the object it leads to. */
interface Relationship {
  readonly field: Checked;
  /** `null` where that is not known, also where the lookup can point at several objects. */
  readonly leadsTo: string | null;
  /**
   * The model of the standard objects says that the lookup can point at several objects, and `leadsTo` is the one of
   * them the short lists take: what is read of the record is `probable` at most (decision record 0187).
   */
  readonly guessed?: true;
  /** The objects the lookup can point at, where the description or the model names several (decision record 0260). */
  readonly among?: readonly string[];
}

/** The objects of the owner of a record: a user, or a queue, which is a group. */
const OWNERS: readonly string[] = ['Group', 'User'];

/**
 * The objects beside `User` that the owner of a record and the folder of an email template can be of, and that take no
 * custom field and no record type: what the model of the standard objects lacks of them, they lack (decision record
 * 0260). An org describes them only where a snapshot of it holds a file of them, which Salesforce does not hand out.
 */
const WHOLE_IN_THE_MODEL: ReadonlySet<string> = new Set(['folder', 'group', 'organization']);

/** Which of several objects have a field or a relationship of a name (decision record 0260). */
interface Having {
  readonly has: readonly string[];
  /** One of the others can have it unseen: nothing the snapshot holds says every field of it. */
  readonly unseen: boolean;
}

/** A child relationship: the lookup field of the child object that defines it, and that object. */
interface ChildRelationship {
  readonly field: Checked;
  readonly object: string;
}

/** A record of a custom metadata type that a file of the snapshot holds. */
export interface MetadataRecord {
  /** Its name without its type: `Invoice_Late_Fee` of `Billing_Rule.Invoice_Late_Fee`. */
  readonly name: string;
  /** The value of each field it gives one, by the folded name of the field. */
  readonly values: ReadonlyMap<string, string>;
  /**
   * The fields its file gives two values that differ, or a value and none, folded. Which of them the org holds is not
   * known here.
   */
  readonly twice?: ReadonlySet<string>;
  /** The fields its file names and gives no value, folded: they are empty in the org (decision record 0259). */
  readonly none?: ReadonlySet<string>;
  /** The fields whose value its file gives the type `xsd:string`, folded (decision record 0224). */
  readonly asText?: ReadonlySet<string>;
  /** The fields whose value its file gives no type, folded (decision record 0224). */
  readonly noType?: ReadonlySet<string>;
  /**
   * The source defines the record in more than one place, also under a name that differs only in case, and this is
   * the definition that is read (decision record 0214). Which definition the org holds is not known here, so no value
   * of a field of this one is sure.
   */
  readonly elsewhere?: true;
}

/** What records of custom metadata types and field sets hold, by the files of the snapshot. */
export interface HeldNames {
  /** The records of each custom metadata type, by the folded name of the type with its suffix. */
  readonly records: ReadonlyMap<string, readonly MetadataRecord[]>;
  /**
   * The path of each field a field set holds, as its file writes it, by the folded name of the field set after the
   * name of its object: `invoice__c.invoice_summary`.
   */
  readonly fieldSets: ReadonlyMap<string, readonly string[]>;
  /**
   * The events of the transaction security policies whose condition is a class, by the folded name of the class, with an
   * empty name for one that is not known (decision record 0256).
   */
  readonly events?: ReadonlyMap<string, readonly string[]>;
}

/** The texts the field of records of a custom metadata type holds, where the snapshot says something of them. */
export interface HeldTexts {
  /** Each text once, in the order of the records. */
  readonly texts: readonly string[];
  /** The names of the records that hold each text, in the order of `texts` (decision record 0171). */
  readonly records: readonly (readonly string[])[];
  /**
   * A record that can be read is not in the snapshot, no record that can be read gives the field a value, or one
   * gives a field that no file defines a value of no type, which can be a text (decision record 0224).
   */
  readonly unknown: boolean;
  /**
   * The file of the field says that it holds a text. Otherwise no file that was read defines the field, and only the
   * files of the records say that its values are texts (decision record 0224): the type the code reads it with is
   * not known, since a relationship to a record of another type is written so too.
   */
  readonly byFile: boolean;
}

export interface ApexSchema {
  /** Whether a name is that of an object (`ObjectModel.isObject`), or of one the org described. */
  isObject(name: string): boolean;
  /**
   * Whether only the list of the org makes the name one of an object (`ObjectModel.listedOnly`): Salesforce can have a
   * class of the name (decision record 0168). A description of the object does not change it, since the org describes
   * an object the list names and says nothing of a class of its name (decision record 0207).
   */
  listedOnly(name: string): boolean;
  object(name: string): Checked;
  /** The field `name` of the object `object`. */
  field(object: string, name: string): Checked;
  /** Whether a file defines a field of this name on any object. */
  isFieldName(name: string): boolean;
  /**
   * The relationship `name` of the object `object`, as the files, a description or the rules of the model know it:
   * `Account__r` is the field `Account__c`, and `Owner` the field `OwnerId`.
   */
  relationship(object: string, name: string): Relationship;
  /**
   * Whether a name without `__r` is a relationship of `object`: the description says so, or without one, it is a
   * relationship that every org has (`Owner`, `Account`, `What`) or that the model of the standard objects holds of the
   * object, such as `PersonContact` of an account.
   */
  isRelationship(object: string, name: string): boolean;
  /** Which of `objects` have a field or a relationship `name`. */
  having(objects: readonly string[], name: string): Having;
  /** A child relationship of the object `object`, or `null` where nothing defines one of that name. */
  child(object: string, name: string): ChildRelationship | null;
  /** Whether the org described the object. The model of the standard objects describes none in this sense. */
  described(object: string): boolean;
  /** The record `name` of the custom metadata type `type`, which has its suffix: `Billing_Rule__mdt`. */
  record(type: string, name: string): Checked;
  /** The named credential `name`. */
  credential(name: string): Checked;
  /** The custom label `name`, which has the prefix of its package where it is of one: `ns__Name`. */
  label(name: string): Checked;
  /** The Visualforce page `name`, which has the prefix of its package where it is of one. */
  page(name: string): Checked;
  /**
   * A component of the type `type`, by its whole name: a DataWeave resource, or a sharing reason by the name of its
   * object and its own (decision record 0183).
   */
  component(type: string, name: string): Checked;
  /**
   * The texts that the field `field` of records of the custom metadata type `type` holds: of the records named
   * `names`, which can be none, or of every record of the type that the snapshot holds. `null` among the names is a
   * record that is none of the snapshot. `undefined` where the field holds no text by its file, or the snapshot holds
   * no record of the type. Where no file that was read defines the field, it holds the values that the files of the
   * records give the type `xsd:string` (decision record 0224).
   */
  held(type: string, field: string, names?: readonly (string | null)[]): HeldTexts | undefined;
  /**
   * What a lookup field of the records of a custom metadata type names, as `held` gives a text (decision record 0259):
   * the names of records of another custom metadata type, of objects or of fields. `undefined` for any other field.
   */
  looksUp(type: string, field: string, names?: readonly (string | null)[]): HeldTexts | undefined;
  /**
   * The names of the records of the custom metadata type `type` that can meet every condition of a query (decision
   * record 0223): each record of the snapshot but those whose file shows that they do not meet one, and `null`, a
   * record that is none of the snapshot, where a condition asks for a record by a `DeveloperName` that no record of
   * the snapshot has. `undefined` where the conditions leave out no record and name none that the snapshot lacks, or
   * the snapshot holds no record of the type.
   */
  meeting(type: string, conditions: readonly Asking[]): readonly (string | null)[] | undefined;
  /** The events that Salesforce gives the conditions of transaction security policies (`HeldNames.events`). */
  policyEvents(): ReadonlyMap<string, readonly string[]>;
  /** Of the records of the custom metadata type `type` with these names, or of all: those that leave `field` empty. */
  empty(type: string, field: string, names?: readonly (string | null)[]): readonly string[];
  /** The names of the records of the custom metadata type `type` that the snapshot holds. */
  recordNames(type: string): readonly string[];
  /**
   * For a condition of a query of the custom metadata type `type` that compares a field with a value the code is
   * handed (decision record 0230): of a record, by its name, the values that the field holds as the query sees them.
   * The query gives the record only where the code is handed one of them (`=`), or not where it is handed the first
   * (`!=`). None, where the record can meet the condition whatever the code is handed. `undefined` where `meeting` does
   * not read such a condition.
   */
  letting(type: string, condition: Omit<Asking, 'values'>): ((name: string) => readonly string[]) | undefined;
  /**
   * The field set `name` of the object `object`, and the path of each field it holds, which is `undefined` where the
   * snapshot does not hold the field set.
   */
  fieldSet(object: string, name: string): { readonly checked: Checked; readonly members?: readonly string[] };
}

/** What a condition of a query asks of a field: a condition of the query, or one with the value the code gives it. */
export interface Asking extends Omit<Condition, 'field'> {
  readonly field: Pick<Condition['field'], 'text'>;
  /** Texts known in part that the field can hold as well, where it is to hold one of some (decision record 0259). */
  readonly shapes?: readonly Shape[];
}

/** A text known in part: its known parts, and `null` for each that can be any text. */
export type Shape = readonly (string | null)[];

interface Described {
  readonly name: string;
  /** By folded name. */
  readonly fields: ReadonlyMap<string, ObjectDescription['fields'][number]>;
  /** By the folded name of the relationship. */
  readonly relationships: ReadonlyMap<string, ObjectDescription['fields'][number]>;
  /** By the folded name of the relationship. */
  readonly children: ReadonlyMap<string, ObjectDescription['childRelationships'][number]>;
  /** The folded names of the child relationships it names more than once, each with another lookup field. */
  readonly twice: ReadonlySet<string>;
}

/** The key of a component, or `null` for a name that cannot be one. */
function keyOf(type: 'CustomObject' | 'CustomField', fullName: string): Target['to'] {
  try {
    return buildKey({ type, fullName });
  } catch {
    return null;
  }
}

/** Whether a field of a custom metadata type is a picklist, whose value the code reads as a text (decision record 0259). */
const isPicklist = (facts: FieldFacts): boolean => foldName(facts.type ?? '') === 'picklist';

/** Whether a field of a custom metadata type is a lookup, to records of another one or to an object or a field. */
const looksUp = (facts: FieldFacts): boolean => foldName(facts.type ?? '') === 'metadatarelationship';

const NOTHING_HELD: HeldNames = { records: new Map(), fieldSets: new Map() };

/** A component that a reference names by a name with its parent, which a file of the snapshot may define. */
const componentOf = (model: ObjectModel, type: string, name: string): Checked => {
  const target = model.component(type, name);
  const resolved = target.resolution === 'resolved';
  return { target, checked: resolved, known: resolved, notDescribed: false };
};

/** The descriptions by the folded name of their objects. */
function byName(descriptions: readonly ObjectDescription[]): Map<string, Described> {
  const byObject = new Map<string, Described>();
  for (const description of descriptions) {
    const fields = new Map<string, ObjectDescription['fields'][number]>();
    const relationships = new Map<string, ObjectDescription['fields'][number]>();
    for (const field of description.fields) {
      fields.set(foldName(field.name), field);
      if (field.relationshipName !== null) relationships.set(foldName(field.relationshipName), field);
    }
    const children = new Map<string, ObjectDescription['childRelationships'][number]>();
    const twice = new Set<string>();
    for (const child of description.childRelationships) {
      const folded = foldName(child.relationshipName);
      const before = children.get(folded);
      if (
        before !== undefined &&
        `${foldName(before.childSObject)}.${foldName(before.field)}` !==
          `${foldName(child.childSObject)}.${foldName(child.field)}`
      ) {
        twice.add(folded);
      }
      children.set(folded, child);
    }
    byObject.set(foldName(description.name), { name: description.name, fields, relationships, children, twice });
  }
  return byObject;
}

/** The types of a field of a custom metadata type whose value a query compares as a text, folded. */
const COMPARED_AS_TEXT: ReadonlySet<string> = new Set(['text', 'textarea', 'picklist']);

/** The words that the file of a record writes for a checkbox that is set and for one that is not. */
const CHECKBOX: ReadonlyMap<string, string> = new Map([
  ['true', 'true'],
  ['1', 'true'],
  ['false', 'false'],
  ['0', 'false'],
]);

/**
 * What `DeveloperName` of a record holds, first, and its name as a whole. The name of a record of a package starts
 * with the prefix of the package and `__`, which are no part of `DeveloperName`, and no other name holds `__`.
 */
function developerNames(name: string): readonly string[] {
  const prefixed = name.indexOf('__');
  return prefixed > 0 && prefixed + 2 < name.length ? [name.slice(prefixed + 2), name] : [name];
}

/**
 * What the field of a condition of a query holds of a record, as the query sees it, and any other way to write it, or
 * `undefined` for a condition that is not read: one on a field whose file does not say that it is a text, a picklist
 * or a checkbox, with a value of another kind than the field, or on a field of Salesforce other than `DeveloperName`.
 * Nothing for a record whose file leaves the field out or gives it two values that differ, or a value and none, and for
 * one that the source defines in a second place, but of its name: what the field holds in the org is not known here. A
 * field that the file names and gives no value is empty, which a query takes for an empty text.
 */
function holding(
  condition: Omit<Asking, 'values'>,
  type: string | null,
): ((record: MetadataRecord) => readonly string[]) | undefined {
  const field = foldName(condition.field.text);
  const kind = foldName(type ?? '');
  const valueOf = (record: MetadataRecord): readonly string[] => {
    const unsure = record.elsewhere === true || record.twice?.has(field) === true;
    const value = unsure
      ? undefined
      : (record.values.get(field) ?? (record.none?.has(field) === true ? '' : undefined));
    return value === undefined ? [] : [value];
  };
  if (condition.ofBoolean) {
    if (kind !== 'checkbox') return undefined;
    return (record) => valueOf(record).flatMap((value) => CHECKBOX.get(value.toLowerCase()) ?? []);
  }
  if (field === 'developername') return (record) => developerNames(record.name);
  return COMPARED_AS_TEXT.has(kind) ? valueOf : undefined;
}

/**
 * The parts of the pattern of a `LIKE`: `%` stands for any text, and `_`, which is one character, is taken for one. `\_`
 * and `\%` are the characters themselves, and what else begins with a backslash is any text.
 */
export const shapeOfLike = (pattern: string): Shape =>
  (pattern.match(/\\[\s\S]?|[%_]|[^\\%_]+/g) ?? ['']).map((part) =>
    /^\\[%_]$/.test(part) ? part.slice(1) : /^[\\%_]/.test(part) ? null : part,
  );

/** What a text known in part can be, compared as loosely as a query may compare texts. */
function canBe(shape: Shape): (text: string) => boolean {
  const parts = shape.map((part) =>
    part === null || !isPlain(part)
      ? '.*'
      : part.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`).replace(/\s+/g, String.raw`\s+`),
  );
  const form = new RegExp(String.raw`^\s*${parts.join('')}\s*$`, 'is');
  return (text) => form.test(text);
}

/** The texts known in part of a condition, with the pattern of a `LIKE`. */
const shapesOf = (condition: Asking): readonly Shape[] => [
  ...(condition.shapes ?? []),
  ...(condition.like === true ? condition.values.map(shapeOfLike) : []),
];

/**
 * Whether a record can meet a condition of a query (decision record 0223), as far as its file says (`holding`), or
 * `undefined` for a condition that is not read. A record is left out only where it is sure: where the field is to hold
 * a text, a record that holds another one however loosely it is compared, and where it is to hold none of some texts,
 * a record that holds exactly the first of what `holding` gives.
 */
function canMeet(condition: Asking, type: string | null): ((record: MetadataRecord) => boolean) | undefined {
  const heldBy = holding(condition, type);
  if (heldBy === undefined) return undefined;
  const values = condition.like === true ? [] : condition.values;
  const plain = values.every(isPlain);
  const wanted = new Set(values.map(loosely));
  const shapes = shapesOf(condition).map(canBe);
  return (record) => {
    const held = heldBy(record);
    const [first] = held;
    if (first === undefined) return true;
    if (!condition.holds) return !values.includes(first);
    if (!plain) return true;
    return held.some((one) => !isPlain(one) || wanted.has(loosely(one)) || shapes.some((can) => can(one)));
  };
}

/** Whether a condition asks for a record by a `DeveloperName` that none of the records has. */
function namesALackingRecord(condition: Asking, records: readonly MetadataRecord[]): boolean {
  if (!condition.holds || condition.ofBoolean || foldName(condition.field.text) !== 'developername') return false;
  const held = records.flatMap((record) => developerNames(record.name));
  const names = new Set(held.map(loosely));
  const values = condition.like === true ? [] : condition.values;
  // An empty text is that of a variable or an item that can be `null`, and names nothing.
  if (values.some((value) => value !== '' && isPlain(value) && !names.has(loosely(value)))) return true;
  return shapesOf(condition).some((shape) => shape.some((part) => part !== '') && !held.some(canBe(shape)));
}

/**
 * The schema of a snapshot: of its files (`model`), of the descriptions of the org it was taken of, and of the objects
 * of the model of the standard objects it is given (`standard`, decision record 0187), which only count where no
 * description of the org describes the object.
 */
export function buildApexSchema(
  model: ObjectModel,
  descriptions: readonly ObjectDescription[] = [],
  held: HeldNames = NOTHING_HELD,
  standard: readonly ObjectDescription[] = [],
): ApexSchema {
  const byObject = byName(descriptions);
  const byStandard = byName(standard);
  const describedOf = (object: string): Described | undefined => byObject.get(foldName(object));
  /** What the model of the standard objects says of an object the org did not describe. */
  const standardOf = (object: string): Described | undefined =>
    describedOf(object) === undefined ? byStandard.get(foldName(object)) : undefined;

  const object = (name: string): Checked => {
    const target = model.object(name);
    if (isDefined(target) || model.knowsObject(name)) {
      return { target, checked: true, known: true, notDescribed: false };
    }
    // A name that only the list knows by a name without a suffix stays as the list makes it, also where the org
    // described the object: it can be a class of Salesforce (decision records 0168 and 0207).
    const described = model.listedOnly(name) ? undefined : describedOf(name);
    if (described !== undefined) {
      const to = keyOf('CustomObject', name);
      if (to !== null) {
        return {
          target: { to, toType: 'CustomObject', resolution: 'external' },
          checked: true,
          known: true,
          notDescribed: false,
        };
      }
    }
    return { target, checked: false, known: false, notDescribed: false };
  };

  const field = (objectName: string, name: string): Checked => {
    const target = model.field(objectName, name);
    if (isDefined(target)) return { target, checked: true, known: true, notDescribed: false };
    const described = describedOf(objectName);
    if (described === undefined) {
      // The model of the standard objects checks a field it holds, and says nothing of one it lacks (decision record
      // 0187).
      const to = standardOf(objectName)?.fields.has(foldName(name))
        ? (target.to ?? keyOf('CustomField', `${objectName}.${name}`))
        : null;
      if (to !== null) {
        return {
          target: { to, toType: 'CustomField', resolution: 'external' },
          checked: true,
          known: true,
          notDescribed: false,
        };
      }
      return {
        target,
        checked: false,
        known: target.resolution === 'external' && isListedField(objectName, name),
        notDescribed: false,
      };
    }
    if (described.fields.has(foldName(name))) {
      const to = target.to ?? keyOf('CustomField', `${objectName}.${name}`);
      if (to !== null) {
        return {
          target: { to, toType: 'CustomField', resolution: 'external' },
          checked: true,
          known: true,
          notDescribed: false,
        };
      }
    }
    return {
      target: { to: null, toType: 'CustomField', resolution: 'unresolved' },
      checked: false,
      known: false,
      notDescribed: true,
      lacks: name,
    };
  };

  const relationship = (objectName: string, name: string): Relationship => {
    const fromFiles = model.relationship(objectName, name);
    const described = describedOf(objectName);
    const inFile = isDefined(fromFiles.field);
    // The files come first where a file says where the lookup leads. The file of a standard lookup, such as
    // `Account.PersonIndividualId`, names no object: there the description says it, and the short lists only after it
    // (decision record 0136).
    if (inFile && saysWhereItLeads(model.facts(objectName, lookupFieldOf(name)))) {
      return { field: field(objectName, lookupFieldOf(name)), leadsTo: fromFiles.leadsTo };
    }
    if (described === undefined) {
      // The model of the standard objects says where a relationship it holds leads where that is one object (decision
      // record 0187). Of a relationship to several objects, such as `Owner` of a case, the short lists take one, where
      // the model names it among them: what is read of the record is `probable` at most, since it can be of another.
      const ofModel = standardOf(objectName)?.relationships.get(foldName(name));
      if (ofModel === undefined) {
        const { leadsTo } = fromFiles;
        // The short lists take the owner of a record for a user, and it can be a queue.
        const isOwner = foldName(name) === 'owner' && foldName(leadsTo ?? '') === 'user';
        return {
          field: field(objectName, lookupFieldOf(name)),
          leadsTo,
          ...(isOwner ? { among: OWNERS } : {}),
        };
      }
      const behind = field(objectName, ofModel.name);
      const [only, ...others] = ofModel.referenceTo;
      if (only !== undefined && others.length === 0) return { field: behind, leadsTo: only };
      const guess = fromFiles.leadsTo;
      return guess !== null && ofModel.referenceTo.some((one) => foldName(one) === foldName(guess))
        ? { field: behind, leadsTo: guess, guessed: true, among: ofModel.referenceTo }
        : { field: behind, leadsTo: null, among: ofModel.referenceTo };
    }
    const one = described.relationships.get(foldName(name));
    if (one === undefined) {
      return { field: field(objectName, lookupFieldOf(name)), leadsTo: inFile ? fromFiles.leadsTo : null };
    }
    const [only, ...others] = one.referenceTo;
    const behind = field(objectName, one.name);
    if (only !== undefined && others.length === 0) return { field: behind, leadsTo: only };
    return { field: behind, leadsTo: null, ...(only === undefined ? {} : { among: one.referenceTo }) };
  };

  const having = (objects: readonly string[], name: string): Having => {
    const has = objects.filter((one) => field(one, name).known || relationship(one, name).field.known);
    // The model of the standard objects never says that an object lacks a field (decision record 0187), but of those
    // that no org adds anything to.
    const isWhole = (one: string): boolean =>
      describedOf(one) !== undefined || (WHOLE_IN_THE_MODEL.has(foldName(one)) && standardOf(one) !== undefined);
    return { has, unseen: objects.some((one) => !has.includes(one) && !isWhole(one)) };
  };

  const isRelationship = (objectName: string, name: string): boolean => {
    const described = describedOf(objectName);
    if (described !== undefined) return described.relationships.has(foldName(name));
    // The model of the standard objects adds the relationships it holds to the short lists. It takes one away only
    // where it holds a field of that name and no relationship of it, as `LastModifiedBy` of a `FlowDefinitionView`, a
    // text: no org adds a relationship of a name without a suffix to a standard object.
    const ofModel = standardOf(objectName);
    if (ofModel?.relationships.has(foldName(name)) === true) return true;
    if (ofModel?.fields.has(foldName(name)) === true) return false;
    return standardLookupField(name) !== undefined;
  };

  const child = (objectName: string, name: string): ChildRelationship | null => {
    const fromFiles = model.childRelationship(objectName, name);
    // A lookup field that a file defines comes first, then the description, then the short lists.
    if (fromFiles !== null && isDefined(fromFiles.field)) {
      return {
        field: { target: fromFiles.field, checked: true, known: true, notDescribed: false },
        object: fromFiles.object,
      };
    }
    // The description of the org, or else the model of the standard objects (decision record 0187).
    const folded = foldName(name);
    const fromOrg = describedOf(objectName);
    const parent = fromOrg ?? standardOf(objectName);
    const one = parent?.children.get(folded);
    if (parent !== undefined && one !== undefined) {
      const behind = field(one.childSObject, one.field);
      // A name the parent gives two child relationships of, each with another lookup field, says not which field it
      // is: the last is taken, and not checked.
      if (parent.twice.has(folded)) {
        return {
          field: behind.notDescribed ? behind : { ...behind, checked: false, known: true },
          object: one.childSObject,
        };
      }
      // The description of the parent names the field behind the relationship, so it checks the field also where
      // the org did not describe the child object. A description of the child object that lacks the field wins. The
      // model of the standard objects checks it only where it holds the child object for the analysis, as `field` does:
      // an object the org was asked to describe because the snapshot holds a file of it, or that the org does not list,
      // it does not hold (decision records 0187 and 0207).
      if (behind.checked || behind.notDescribed) return { field: behind, object: one.childSObject };
      if (fromOrg === undefined) return { field: { ...behind, known: true }, object: one.childSObject };
      const to = behind.target.to ?? keyOf('CustomField', `${one.childSObject}.${one.field}`);
      if (to === null) return { field: { ...behind, known: true }, object: one.childSObject };
      return {
        field: {
          target: { to, toType: 'CustomField', resolution: 'external' },
          checked: true,
          known: true,
          notDescribed: false,
        },
        object: one.childSObject,
      };
    }
    if (fromFiles === null) return null;
    return {
      field: { target: fromFiles.field, checked: false, known: true, notDescribed: false },
      object: fromFiles.object,
    };
  };

  /**
   * The values that records of a custom metadata type give a field that its file says to be one of `isOne`, with the
   * records that hold each (`held`).
   */
  const valuesOf = (
    type: string,
    field: string,
    names: readonly (string | null)[] | undefined,
    isOne: (facts: FieldFacts) => boolean,
  ): HeldTexts | undefined => {
    const records = held.records.get(foldName(type));
    if (records === undefined) return undefined;
    const folded = foldName(field);
    const facts = model.facts(type, field);
    // A field that no file that was read defines, as in a repository that holds the records of a type and not
    // each of its fields, is read by what the file of each record says of its value (decision record 0224).
    const ofText = (one: MetadataRecord): boolean => facts !== undefined || one.asText?.has(folded) === true;
    if (facts === undefined ? !records.some(ofText) : !isOne(facts)) return undefined;
    // The code names no record that can be: it gets none, whose field names nothing.
    const byFile = facts !== undefined;
    if (names?.length === 0) return { texts: [], records: [], unknown: false, byFile };
    // A record the code makes is named so that no record of the snapshot is it.
    const wanted = names === undefined ? undefined : new Set(names.map((name) => foldName(name ?? '')));
    const read = wanted === undefined ? records : records.filter((one) => wanted.has(foldName(one.name)));
    const texts = new Map<string, string[]>();
    // A value of no type, of a field that no file defines: nothing says whether it is a text, so it is not read,
    // and the field can hold a text that is not known.
    let loose = false;
    for (const one of read) {
      if (!byFile && one.noType?.has(folded) === true) loose = true;
      const value = ofText(one) ? one.values.get(folded) : undefined;
      if (value !== undefined) texts.set(value, [...(texts.get(value) ?? []), one.name]);
    }
    // A record the code names that the snapshot does not hold, or makes, can hold any text.
    const missing = wanted !== undefined && wanted.size > new Set(read.map((one) => foldName(one.name))).size;
    const unknown = missing || loose || texts.size === 0;
    return { texts: [...texts.keys()], records: [...texts.values()], unknown, byFile };
  };

  return {
    isObject: (name) => model.isObject(name) || describedOf(name) !== undefined,
    listedOnly: (name) => model.listedOnly(name),
    object,
    field,
    isFieldName: (name) => model.isFieldName(name),
    relationship,
    isRelationship,
    having,
    child,
    described: (name) => describedOf(name) !== undefined,
    record: (type, name) => {
      // A record is named after its type without the suffix, and in a few sources with it (`analyse.ts`).
      const plain = componentOf(model, 'CustomMetadata', `${type.replace(/__mdt$/i, '')}.${name}`);
      const suffixed = plain.checked ? plain : componentOf(model, 'CustomMetadata', `${type}.${name}`);
      return suffixed.checked ? suffixed : plain;
    },
    credential: (name) => componentOf(model, 'NamedCredential', name),
    label: (name) => componentOf(model, 'CustomLabel', name),
    page: (name) => componentOf(model, 'ApexPage', name),
    component: (type, name) => componentOf(model, type, name),
    held: (type, field, names) => valuesOf(type, field, names, (facts) => holdsText(facts) || isPicklist(facts)),
    looksUp: (type, field, names) => valuesOf(type, field, names, looksUp),
    meeting: (type, conditions) => {
      const records = held.records.get(foldName(type));
      if (records === undefined || conditions.length === 0) return undefined;
      const can = conditions.flatMap((condition) => {
        const meets = canMeet(condition, model.facts(type, condition.field.text)?.type ?? null);
        return meets === undefined ? [] : [meets];
      });
      const left = can.length === 0 ? records : records.filter((record) => can.every((meets) => meets(record)));
      // A record that a condition names and the snapshot does not hold is none of the snapshot, as one that
      // `getInstance` names is.
      const lacking = conditions.some((condition) => namesALackingRecord(condition, records));
      if (left.length === records.length && !lacking) return undefined;
      return [...left.map((record) => record.name), ...(lacking ? [null] : [])];
    },
    empty: (type, field, names) => {
      const wanted = names === undefined ? undefined : new Set(names.map((name) => foldName(name ?? '')));
      return (held.records.get(foldName(type)) ?? [])
        .filter((one) => one.elsewhere !== true && one.none?.has(foldName(field)) === true)
        .filter((one) => wanted === undefined || wanted.has(foldName(one.name)))
        .map((one) => one.name);
    },
    recordNames: (type) => (held.records.get(foldName(type)) ?? []).map((record) => record.name),
    letting: (type, condition) => {
      const heldBy = holding(condition, model.facts(type, condition.field.text)?.type ?? null);
      if (heldBy === undefined) return undefined;
      const records = new Map(held.records.get(foldName(type))?.map((record) => [record.name, record]));
      return (name) => {
        const record = records.get(name);
        return record === undefined ? [] : heldBy(record);
      };
    },
    fieldSet: (object, name) => {
      const checked = componentOf(model, 'FieldSet', `${object}.${name}`);
      const members = held.fieldSets.get(`${foldName(object)}.${foldName(name)}`);
      return members === undefined ? { checked } : { checked, members };
    },
    policyEvents: () => held.events ?? new Map(),
  };
}

/**
 * The model of objects that the readers other than Apex resolve names against, with the descriptions of the org
 * (decision record 0141) and the model of the standard objects (decision record 0187): where the description of an
 * object, or the model where no description of the org describes it, names a relationship and the object it leads to,
 * and no file of the snapshot says where it leads, the relationship leads there. So `Parent` of an email message leads
 * to a case and `PersonContact` of an account to a contact, as in the code of Apex. Where neither names the
 * relationship, or it names several objects, the model answers as before, by its files and its short lists: a
 * description can lack a field the user who took the snapshot cannot see. A field is defined where a file, the
 * description or the model of the standard objects holds it, and absent only where the org described the object
 * without it (`fieldOn`, decision record 0167). A child relationship is the lookup field a file defines, else the one
 * the description or the model names, else the one of the short lists, as in Apex. The field behind a relationship and
 * every other answer are the model's.
 */
export function describedModel(model: ObjectModel, schema: ApexSchema): ObjectModel {
  return {
    ...model,
    // A file of the field, the description of its object (decision record 0167) or the model of the standard objects.
    // An object the org did not describe is as the files and the model say.
    fieldOn: (object, name): FieldOn => {
      const checked = schema.field(object, name);
      if (checked.checked) return { is: 'defined', target: checked.target };
      return schema.described(object) ? { is: 'absent' } : model.fieldOn(object, name);
    },
    relationship: (object, name) => {
      const fromFiles = model.relationship(object, name);
      if (!schema.isRelationship(object, name)) return fromFiles;
      return { field: fromFiles.field, leadsTo: schema.relationship(object, name).leadsTo ?? fromFiles.leadsTo };
    },
    // Decision record 0187 changes point 4 of record 0141: the readers other than Apex follow the child relationships
    // that a description or the model of the standard objects names. A field that a description of the child object
    // lacks is not taken: these readers do not check a name against the descriptions.
    childRelationship: (object, name) => {
      const fromFiles = model.childRelationship(object, name);
      if (fromFiles !== null && isDefined(fromFiles.field)) return fromFiles;
      const found = schema.child(object, name);
      if (found === null || found.field.target.resolution === 'unresolved') return fromFiles;
      return { field: found.field.target, object: found.object };
    },
  };
}

/** Whether the file of a lookup field says where it leads: it names the objects, or it is a hierarchy field. */
function saysWhereItLeads(facts: FieldFacts | undefined): boolean {
  return facts !== undefined && (facts.referenceTo.length > 0 || facts.type === 'Hierarchy');
}
