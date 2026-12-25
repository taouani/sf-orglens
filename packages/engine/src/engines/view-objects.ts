/**
 * What is inside an object, a field, a validation rule, a record type, a field set and a record of a custom metadata
 * type (decision record 0243).
 *
 * An object is made of many files in a repository: one of its own, and one for each field, record type, rule and so on.
 * In the form of the Metadata API it is one file with all of them. Either way its parts are the components the snapshot
 * knows below it, and each is read from the file that defines it. A standard field mostly has no file. What is known of
 * it is what the org said when it described the object, or the model of the standard objects that the engine ships, and
 * each field says which.
 */
import type { JsonValue } from '../core/errors.ts';
import { foldName, keyOrNull, parseKey } from '../core/keys.ts';
import type { DescribedField } from '../sources/describe.ts';
import type { XmlElement } from '../extraction/xml.ts';
import { PARTS } from './defaults.ts';
import {
  partsNotRead,
  type Facts,
  type ComponentToShow,
  type ComponentView,
  type NotShown,
  type OpenComponent,
  type ShownAttributes,
  type ShownItem,
  type ShownSection,
  type SnapshotContents,
  type UnreadPart,
} from './view.ts';

/** The types with a view here. The files of an object and of its parts name them so. */
export const OBJECT_TYPES: ReadonlySet<string> = new Set([
  'CustomField',
  'CustomMetadata',
  'CustomObject',
  'FieldSet',
  'RecordType',
  'ValidationRule',
]);

/** The parts of an object by the names of their elements in its file, in the form of the Metadata API. */
const PARTS_OF_OBJECT = PARTS['CustomObject'] ?? {};
/** The parts of an object that have no view of their own, by the names of their sections. */
const OTHER_SECTIONS = Object.entries(PARTS_OF_OBJECT).filter(([, type]) => !OBJECT_TYPES.has(type));

/** What the ending of its name says an object is. What a custom setting is, only its file says. */
const KIND_BY_ENDING: Readonly<Record<string, string>> = {
  __b: 'big-object',
  __c: 'custom-object',
  __e: 'platform-event',
  __kav: 'knowledge-object',
  __mdt: 'custom-metadata-type',
  __x: 'external-object',
};
/** What an object is, by its name. `null` where the name does not say it. */
function kindOf(folded: string, hasFile: boolean): string | null {
  const ending = /__[a-z]+$/.exec(folded)?.[0];
  if (ending === undefined) return 'standard-object';
  return ending === '__c' && !hasFile ? null : (KIND_BY_ENDING[ending] ?? null);
}

/** The part of a name behind the object: `Amount__c` of `Invoice__c.Amount__c`. */
const own = (name: string): string => name.slice(name.indexOf('.') + 1);

/** Who says what is known of a field that no file of the snapshot says. */
type Describer = 'org' | 'standard-model';
interface Described {
  readonly by: Describer;
  readonly field: DescribedField;
}

/**
 * The names under which an entry says something that no element of that name says: when a value of a picklist can be
 * chosen, and the type of a value of a record of a custom metadata type. What a file writes under one stands in
 * `(written)`. A test holds that the Salesforce library declares no element of such a name.
 */
export const OWN_OF_VALUE = { picklist: ['controlledBy'], record: ['type'] } as const;

/**
 * The values of a picklist, from the elements that hold them. `ruled` are the entries of a field that say when each can
 * be chosen. It is `null` for the values of a value set shown alone: no field controls them there, so nothing is said
 * of that.
 */
export function picklistValues(values: readonly Facts[], ruled: readonly Facts[] | null, here: boolean): ShownItem[] {
  // What the entries of the field say of the values of each name. A value is found by its name as its entry shows it.
  const byRules = new Map<string, string[]>();
  for (const value of ruled === null ? [] : values) {
    const name = value.peek('fullName');
    if (name !== null) byRules.set(name, []);
  }
  for (const rule of ruled ?? []) {
    // An entry is read whole or not at all. One for a value that the field does not define, as of a global value set,
    // and one that says more than a name and the values that allow it, stays an element of the file as it is.
    const read = rule.wholly((held) => {
      const name = held.text('valueName');
      const list = name === null ? undefined : byRules.get(name);
      return list === undefined ? null : { list, allowedBy: held.texts('controllingFieldValue') };
    });
    if (read !== null) for (const value of read.allowedBy) read.list.push(value);
  }
  return values.map((value) => {
    const name = value.text('fullName') ?? '';
    const said = { label: value.text('label'), default: value.flag('default'), isActive: value.flag('isActive') };
    if (ruled === null) return { key: null, name, line: here ? value.line : null, attributes: value.withRest(said) };
    // A file of a version before 38 says beside each value when it can be chosen.
    const controlledBy = [...value.texts('controllingFieldValues'), ...(byRules.get(name) ?? [])];
    // When a value can be chosen is put together of what two places of the file say, and no element of that name says it.
    const attributes = value.withRest({ ...said, controlledBy }, { own: OWN_OF_VALUE.picklist });
    return { key: null, name, line: here ? value.line : null, attributes };
  });
}

/**
 * The single facts of a field. `facts` is `null` for a field without a file, and for one whose file cannot be read
 * (`unread`). What its file does not say of its type and of what it points at is taken from the description of its
 * object, and `from` says who said what is there.
 */
function fieldAttributes(facts: Facts | null, described: Described | null, unread = false): Record<string, JsonValue> {
  const older = facts?.group('picklist') ?? null;
  const set = facts?.group('valueSet') ?? older;
  let type = facts?.text('type') ?? null;
  let referenceTo: readonly string[] = facts?.texts('referenceTo') ?? [];
  const from: string[] = facts !== null ? ['file'] : unread ? ['unread-file'] : [];
  if (described !== null) {
    const says = described.field;
    if (type === null || (referenceTo.length === 0 && says.referenceTo.length > 0)) from.push(described.by);
    type ??= says.type;
    if (referenceTo.length === 0) referenceTo = says.referenceTo;
  }
  const text = (name: string): string | null => facts?.text(name) ?? null;
  const flag = (name: string): boolean | null => facts?.flag(name) ?? null;
  const number = (name: string): number | null => facts?.number(name) ?? null;
  return {
    label: text('label'),
    type,
    length: number('length'),
    precision: number('precision'),
    scale: number('scale'),
    required: flag('required'),
    unique: flag('unique'),
    externalId: flag('externalId'),
    caseSensitive: flag('caseSensitive'),
    defaultValue: text('defaultValue'),
    formula: text('formula'),
    formulaTreatBlanksAs: text('formulaTreatBlanksAs'),
    summaryOperation: text('summaryOperation'),
    summarizedField: text('summarizedField'),
    summaryForeignKey: text('summaryForeignKey'),
    referenceTo,
    relationshipName: text('relationshipName'),
    relationshipLabel: text('relationshipLabel'),
    deleteConstraint: text('deleteConstraint'),
    valueSetName: set?.text('valueSetName') ?? null,
    restricted: set?.flag('restricted') ?? null,
    sorted: (set?.group('valueSetDefinition') ?? older)?.flag('sorted') ?? null,
    controllingField: set?.text('controllingField') ?? null,
    displayFormat: text('displayFormat'),
    startingNumber: number('startingNumber'),
    description: text('description'),
    inlineHelpText: text('inlineHelpText'),
    from,
  };
}

/** The types of a field that has a list of values, as a file and a description of an object write them. */
const PICKLISTS: ReadonlySet<string> = new Set(['combobox', 'multipicklist', 'multiselectpicklist', 'picklist']);

/** Where the values of a field stand: in its file, in a global value set, or nowhere that is known. */
type ValuesOf =
  | { readonly in: 'file'; readonly values: readonly Facts[]; readonly ruled: readonly Facts[] }
  | { readonly in: 'set'; readonly name: string; readonly ruled: readonly Facts[] }
  | { readonly in: 'nowhere' };

/** Where the values of a field stand. `null` for a field that has none, by its type. */
function valuesOf(facts: Facts | null, type: string | null): ValuesOf | null {
  const set = facts?.group('valueSet') ?? null;
  const ruled = set?.each('valueSettings') ?? [];
  const inline = set?.group('valueSetDefinition') ?? null;
  if (inline !== null) return { in: 'file', values: inline.each('value'), ruled };
  const name = set?.peek('valueSetName') ?? null;
  if (name !== null) return { in: 'set', name, ruled };
  // The form of the files of a version of the API before 38.
  const older = facts?.group('picklist') ?? null;
  if (older !== null) return { in: 'file', values: older.each('picklistValues'), ruled };
  return type !== null && PICKLISTS.has(foldName(type)) ? { in: 'nowhere' } : null;
}

/** The entries of a global value set, or why they are not known, in a sentence that starts with "Its values". */
function globalValues(
  name: string,
  snapshot: SnapshotContents,
  open: OpenComponent,
): { readonly values: readonly Facts[] } | { readonly unknown: string } {
  // A name that cannot be that of a component is that of no value set of the snapshot.
  const key = keyOrNull('GlobalValueSet', name);
  const set = key === null ? null : snapshot.component(key);
  if (set === null || set.path === null) {
    return { unknown: `Its values are those of the global value set ${name}, which no file of the snapshot defines.` };
  }
  const said = open(set);
  return 'notShown' in said
    ? {
        unknown: `Its values are those of the global value set ${name}, which cannot be read. ${said.notShown.message}`,
      }
    : { values: said.facts.each('customValue') };
}

/** Why the values of a picklist are not known where its file does not say where they are. */
const NO_VALUES =
  'It is a picklist, and its file does not say which values it has. Those of a standard picklist are in a standard value set, which OrgLens does not connect with the field.';

const recordTypeAttributes = (facts: Facts): Record<string, JsonValue> => ({
  label: facts.text('label'),
  active: facts.flag('active'),
  description: facts.text('description'),
  businessProcess: facts.text('businessProcess'),
  compactLayoutAssignment: facts.text('compactLayoutAssignment'),
});

const ruleAttributes = (facts: Facts): Record<string, JsonValue> => ({
  active: facts.flag('active'),
  description: facts.text('description'),
  errorConditionFormula: facts.text('errorConditionFormula'),
  errorDisplayField: facts.text('errorDisplayField'),
  errorMessage: facts.text('errorMessage'),
});

const fieldSetAttributes = (facts: Facts): Record<string, JsonValue> => ({
  label: facts.text('label'),
  description: facts.text('description'),
});

const recordAttributes = (facts: Facts): Record<string, JsonValue> => ({
  label: facts.text('label'),
  description: facts.text('description'),
  protected: facts.flag('protected'),
});

/** The single facts of a part of an object that has no view of its own, such as a list view. */
const otherAttributes = (facts: Facts): Record<string, JsonValue> => ({
  label: facts.text('label') ?? facts.text('masterLabel'),
});

/** The names of the fields that a list of a field set holds. */
const fieldsIn = (facts: Facts, list: string): JsonValue =>
  facts.each(list).flatMap((entry) => {
    const field = entry.text('field');
    return field === null ? [] : [field];
  });

/** A component with a view here: its type, its files, and its element in the file that defines it. */
export interface ObjectToShow extends ComponentToShow {
  readonly type: string;
  readonly files: readonly string[];
  /** `null` for a component that no file defines, or of which the file cannot be read. */
  readonly facts: Facts | null;
  /** Why there are no facts. `null` where there are. */
  readonly notShown: NotShown | null;
}

/** What is known of one field beside its file. */
const describedField = (snapshot: SnapshotContents, folded: string): Described | null => {
  const known = snapshot.described(folded.slice(0, folded.indexOf('.')));
  const field = known?.fields.find((one) => foldName(one.name) === own(folded));
  return known === null || field === undefined ? null : { by: known.by, field };
};

/** The sentence for what is shown of an object or a field without a file. */
const SAID_BY: Readonly<Record<Describer, string>> = {
  org: 'as the org described them',
  'standard-model': 'from the list of standard fields that OrgLens ships, from which an org can differ',
};

function objectView(component: ObjectToShow, snapshot: SnapshotContents, open: OpenComponent): ComponentView {
  const { key, path, facts } = component;
  const folded = parseKey(key).name;
  const known = snapshot.described(folded);
  const parts = snapshot.partsOf(key);
  const failed: UnreadPart[] = [];
  /** The parts that stand in the file of the object, and that a section shows. */
  const shownHere = new Set<XmlElement>();

  /**
   * The entry of a part, by what its file says. The line is one of the file of the object, where the part stands in it.
   * A part without a file is one that something in the snapshot names.
   */
  const itemOf = (
    part: ComponentToShow,
    attributes: (facts: Facts | null, unread: boolean) => ShownAttributes,
  ): ShownItem => {
    const said = part.path === null ? null : open(part);
    const name = own(part.name ?? parseKey(part.key).name);
    const unread = said !== null && 'notShown' in said;
    if (unread) failed.push({ name, message: said.notShown.message });
    const read = said !== null && 'facts' in said ? said.facts : null;
    const here = read !== null && part.path === path;
    if (here) shownHere.add(read.element);
    return { key: part.key, name, line: here ? read.line : null, attributes: attributes(read, unread) };
  };
  const ofType = (type: string): ComponentToShow[] => parts.filter((part) => parseKey(part.key).type === type);

  /** The names of the values of a field, or `null` where they are not known. A global value set is read once. */
  const globals = new Map<string, readonly string[] | null>();
  const namesOf = (values: readonly Facts[]): string[] => values.map((value) => value.peek('fullName') ?? '');
  const valueNames = (read: Facts | null, type: JsonValue | undefined): readonly string[] | null => {
    if (typeof type !== 'string') return null;
    const values = valuesOf(read, type);
    if (values === null) return [];
    if (values.in === 'file') return namesOf(values.values);
    if (values.in === 'nowhere') return null;
    let names = globals.get(values.name);
    if (names === undefined) {
      const said = globalValues(values.name, snapshot, open);
      names = 'values' in said ? namesOf(said.values) : null;
      globals.set(values.name, names);
    }
    return names;
  };

  const fields = (): ShownItem[] => {
    const left = new Map((known?.fields ?? []).map((field) => [foldName(field.name), field]));
    const items = ofType('CustomField').map((part) => {
      const name = own(parseKey(part.key).name);
      const field = left.get(name);
      left.delete(name);
      const described = known === null || field === undefined ? null : { by: known.by, field };
      const item = itemOf(part, (read, unread) => {
        const attributes = fieldAttributes(read, described, unread);
        return { ...attributes, values: valueNames(read, attributes['type']) };
      });
      return part.name === null && field !== undefined ? { ...item, name: field.name } : item;
    });
    // The fields without a file. The snapshot knows the key of one that something refers to.
    const keys = new Set(parts.map((part) => part.key));
    for (const field of left.values()) {
      if (known === null) break;
      const own = keyOrNull('CustomField', `${known.name}.${field.name}`);
      const attributes = { ...fieldAttributes(null, { by: known.by, field }), values: valueNames(null, field.type) };
      items.push({ key: own !== null && keys.has(own) ? own : null, name: field.name, line: null, attributes });
    }
    const order = (item: ShownItem): string => foldName(item.name);
    return items.sort((one, other) => (order(one) < order(other) ? -1 : 1));
  };
  const listed = (
    name: string,
    type: string,
    attributes: (facts: Facts) => Readonly<Record<string, JsonValue>>,
  ): ShownSection => ({
    name,
    items: ofType(type).map((part) => itemOf(part, (read) => (read === null ? {} : attributes(read)))),
  });

  const sections: ShownSection[] = [
    { name: 'fields', items: fields() },
    listed('records', 'CustomMetadata', recordAttributes),
    listed('recordTypes', 'RecordType', recordTypeAttributes),
    listed('validationRules', 'ValidationRule', ruleAttributes),
    listed('fieldSets', 'FieldSet', (read) => ({
      ...fieldSetAttributes(read),
      displayedFields: fieldsIn(read, 'displayedFields'),
      availableFields: fieldsIn(read, 'availableFields'),
    })),
    {
      name: 'actionOverrides',
      items: (facts?.each('actionOverrides') ?? []).map((entry) => ({
        key: null,
        name: entry.text('actionName') ?? '',
        line: entry.line,
        attributes: entry.withRest({
          type: entry.text('type'),
          content: entry.text('content'),
          formFactor: entry.text('formFactor'),
        }),
      })),
    },
    ...OTHER_SECTIONS.map(([name, type]) => listed(name, type, otherAttributes)),
  ];

  const customSettingsType = facts?.text('customSettingsType') ?? null;
  const attributes = {
    kind: customSettingsType === null ? kindOf(folded, facts !== null) : 'custom-setting',
    label: facts?.text('label') ?? null,
    pluralLabel: facts?.text('pluralLabel') ?? null,
    description: facts?.text('description') ?? null,
    nameField: facts?.group('nameField')?.others() ?? null,
    sharingModel: facts?.text('sharingModel') ?? null,
    externalSharingModel: facts?.text('externalSharingModel') ?? null,
    deploymentStatus: facts?.text('deploymentStatus') ?? null,
    visibility: facts?.text('visibility') ?? null,
    customSettingsType,
    eventType: facts?.text('eventType') ?? null,
    publishBehavior: facts?.text('publishBehavior') ?? null,
  };
  // The parts that stand in the file of the object are components of their own, and the sections show them. One that was
  // read in another file, or that stands here twice, stays with what the file says.
  for (const element of Object.keys(PARTS_OF_OBJECT)) {
    for (const entry of facts?.each(element) ?? []) {
      if (shownHere.has(entry.element)) entry.take();
    }
  }

  let { notShown } = component;
  if (notShown?.reason === 'not-held' && known !== null) {
    notShown = {
      ...notShown,
      message: `No file of the snapshot defines it, so its settings are not known. Its fields that have no file are ${SAID_BY[known.by]}.`,
    };
  }
  notShown ??= partsNotRead(failed);
  return { ...viewOf(component), notShown, attributes, sections };
}

/** The view of a component with its attributes and its sections, and with what its element says beside them. */
const viewOf = ({ path, files, facts, notShown }: ObjectToShow): ComponentView => ({
  file: path,
  line: facts?.line ?? null,
  files,
  notShown,
  attributes: {},
  sections: [],
  elements: facts?.rest() ?? [],
});

function fieldView(component: ObjectToShow, snapshot: SnapshotContents, open: OpenComponent): ComponentView {
  const { key, facts } = component;
  const described = describedField(snapshot, parseKey(key).name);
  // A file that Salesforce hides the content of is a file that cannot be read, as one that is no XML.
  const reason = component.notShown?.reason;
  const attributes = fieldAttributes(facts, described, reason === 'not-read' || reason === 'code-hidden');
  const type = typeof attributes['type'] === 'string' ? attributes['type'] : null;
  const values = valuesOf(facts, type);
  const global = values?.in === 'set' ? globalValues(values.name, snapshot, open) : null;
  const items =
    values?.in === 'file'
      ? picklistValues(values.values, values.ruled, true)
      : values?.in === 'set' && global !== null && 'values' in global
        ? picklistValues(global.values, values.ruled, false)
        : [];
  let { notShown } = component;
  if (notShown?.reason === 'not-held' && described !== null) {
    const beside = values === null ? '' : ' Its values are not known.';
    notShown = {
      ...notShown,
      message: `No file of the snapshot defines it. Its type and what it points at are ${SAID_BY[described.by]}.${beside}`,
    };
  }
  if (notShown === null && global !== null && 'unknown' in global) {
    notShown = { reason: 'values-not-known', message: global.unknown };
  } else if (notShown === null && values?.in === 'nowhere') {
    notShown = { reason: 'values-not-known', message: NO_VALUES };
  }
  return { ...viewOf(component), notShown, attributes, sections: [{ name: 'values', items }] };
}

/** A name as Salesforce writes it in a record type, where a character such as a slash is encoded: `In%2FOut`. */
function decoded(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function recordTypeView(component: ObjectToShow, facts: Facts): ComponentView {
  const attributes = recordTypeAttributes(facts);
  const items = facts.each('picklistValues').map((entry): ShownItem => {
    const values = entry.each('values').map((value) => ({
      name: decoded(value.text('fullName') ?? ''),
      isDefault: value.flag('default') ?? false,
    }));
    return {
      key: null,
      name: entry.text('picklist') ?? '',
      line: entry.line,
      attributes: {
        values: values.map((value) => value.name),
        default: values.filter((value) => value.isDefault).map((value) => value.name),
      },
    };
  });
  return { ...viewOf(component), attributes, sections: [{ name: 'picklistValues', items }] };
}

function fieldSetView(component: ObjectToShow, facts: Facts): ComponentView {
  const attributes = fieldSetAttributes(facts);
  const sections = ['displayedFields', 'availableFields'].map((name) => ({
    name,
    items: facts.each(name).map((entry) => ({
      key: null,
      name: entry.text('field') ?? '',
      line: entry.line,
      attributes: entry.withRest({
        isRequired: entry.flag('isRequired'),
        isFieldManaged: entry.flag('isFieldManaged'),
      }),
    })),
  }));
  return { ...viewOf(component), attributes, sections };
}

function recordView(component: ObjectToShow, facts: Facts): ComponentView {
  const attributes = recordAttributes(facts);
  const items = facts.each('values').map((entry) => {
    const name = entry.text('field') ?? '';
    // The type of a value is what the tag of the value says of it, and no element of the entry.
    const attributes = entry.withRest(entry.value('value', name), { own: OWN_OF_VALUE.record });
    return { key: null, name, line: entry.line, attributes };
  });
  return { ...viewOf(component), attributes, sections: [{ name: 'values', items }] };
}

/** Shows an object, a part of one or a record of a custom metadata type. */
export function viewOfObjectType(
  component: ObjectToShow,
  snapshot: SnapshotContents,
  open: OpenComponent,
): ComponentView {
  const { type, facts } = component;
  facts?.named(component.name);
  if (type === 'CustomObject') return objectView(component, snapshot, open);
  if (type === 'CustomField') return fieldView(component, snapshot, open);
  if (facts === null) return viewOf(component);
  if (type === 'RecordType') return recordTypeView(component, facts);
  if (type === 'FieldSet') return fieldSetView(component, facts);
  if (type === 'CustomMetadata') return recordView(component, facts);
  const attributes = ruleAttributes(facts);
  return { ...viewOf(component), attributes };
}
