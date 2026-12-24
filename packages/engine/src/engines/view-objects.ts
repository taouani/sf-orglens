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
import { buildKey, foldName, parseKey } from '../core/keys.ts';
import type { DescribedField } from '../sources/describe.ts';
import { PARTS } from './defaults.ts';
import {
  type Facts,
  type ComponentToShow,
  type ComponentView,
  type NotShown,
  type ShownAttributes,
  type ShownItem,
  type ShownSection,
  type SnapshotContents,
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

/** Finds the element of a component, or says why it cannot be read. */
export type OpenComponent = (component: ComponentToShow) => { readonly facts: Facts } | { readonly notShown: NotShown };

/** The parts of an object by the names of their elements in its file, in the form of the Metadata API. */
const PARTS_OF_OBJECT = PARTS['CustomObject'] ?? {};
/** The parts of an object that have no view of their own, by the names of their sections. */
const OTHER_SECTIONS = Object.entries(PARTS_OF_OBJECT).filter(([, type]) => !OBJECT_TYPES.has(type));

/** What the ending of its name says an object is. */
const KIND_BY_ENDING: Readonly<Record<string, string>> = {
  __b: 'big-object',
  __c: 'custom-object',
  __e: 'platform-event',
  __kav: 'knowledge-object',
  __mdt: 'custom-metadata-type',
  __x: 'external-object',
};
const kindOf = (folded: string): string => KIND_BY_ENDING[/__[a-z]+$/.exec(folded)?.[0] ?? ''] ?? 'standard-object';

/** The part of a name behind the object: `Amount__c` of `Invoice__c.Amount__c`. */
const own = (name: string): string => name.slice(name.indexOf('.') + 1);

/** Who says what is known of a field that no file of the snapshot says. */
type Describer = 'org' | 'standard-model';
interface Described {
  readonly by: Describer;
  readonly field: DescribedField;
}

/** The values of a picklist, from the elements that hold them. `ruled` are the entries that say when each can be chosen. */
function picklistValues(values: readonly Facts[], ruled: readonly Facts[], here: boolean): ShownItem[] {
  const controlledBy = new Map<string, string[]>();
  for (const value of values) {
    const name = value.peek('fullName');
    if (name !== null) controlledBy.set(name, []);
  }
  for (const rule of ruled) {
    const list = controlledBy.get(rule.peek('valueName') ?? '');
    // An entry for a value that the field does not define, as of a global value set, stays an element of the file.
    if (list === undefined) continue;
    rule.text('valueName');
    list.push(...rule.texts('controllingFieldValue'));
  }
  return values.map((value) => {
    const name = value.text('fullName') ?? '';
    return {
      key: null,
      name,
      line: here ? value.line : null,
      attributes: {
        label: value.text('label'),
        default: value.flag('default'),
        isActive: value.flag('isActive'),
        controlledBy: controlledBy.get(name) ?? [],
        ...value.others(),
      },
    };
  });
}

/**
 * The single facts of a field. `facts` is `null` for a field without a file. What its file does not say of its type and
 * of what it points at is taken from the description of its object, and `from` says who said what is there.
 */
function fieldAttributes(facts: Facts | null, described: Described | null): Record<string, JsonValue> {
  const set = facts?.group('valueSet') ?? null;
  let type = facts?.text('type') ?? null;
  let referenceTo: readonly string[] = facts?.texts('referenceTo') ?? [];
  const from: string[] = facts === null ? [] : ['file'];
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
    sorted: set?.group('valueSetDefinition')?.flag('sorted') ?? null,
    controllingField: set?.text('controllingField') ?? null,
    displayFormat: text('displayFormat'),
    startingNumber: number('startingNumber'),
    description: text('description'),
    inlineHelpText: text('inlineHelpText'),
    from,
  };
}

/** The values a field lets a user choose, from its file or from the global value set it names. */
function valuesOfField(facts: Facts, snapshot: SnapshotContents, open: OpenComponent): ShownItem[] {
  const set = facts.group('valueSet');
  if (set === null) return [];
  const ruled = set.each('valueSettings');
  const defined = set.group('valueSetDefinition')?.each('value') ?? [];
  const name = set.peek('valueSetName');
  if (defined.length > 0 || name === null) return picklistValues(defined, ruled, true);
  const global = snapshot.component(buildKey({ type: 'GlobalValueSet', fullName: name }));
  const said = global === null || global.path === null ? null : open(global);
  return said === null || 'notShown' in said ? [] : picklistValues(said.facts.each('customValue'), ruled, false);
}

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
  const failed: NotShown[] = [];

  /** The entry of a part, by what its file says. The line is one of the file of the object, where the part stands in it. */
  const itemOf = (part: ComponentToShow, attributes: (facts: Facts | null) => ShownAttributes): ShownItem => {
    const said = open(part);
    if ('notShown' in said) failed.push(said.notShown);
    const read = 'facts' in said ? said.facts : null;
    return {
      key: part.key,
      name: own(part.name ?? parseKey(part.key).name),
      line: read !== null && part.path === path ? read.line : null,
      attributes: attributes(read),
    };
  };
  const ofType = (type: string): ComponentToShow[] =>
    parts.filter((part) => part.path !== null && parseKey(part.key).type === type);

  const fields = (): ShownItem[] => {
    const left = new Map((known?.fields ?? []).map((field) => [foldName(field.name), field]));
    const items = ofType('CustomField').map((part) => {
      const name = own(parseKey(part.key).name);
      const field = left.get(name);
      left.delete(name);
      const described = known === null || field === undefined ? null : { by: known.by, field };
      return itemOf(part, (read) => ({
        ...fieldAttributes(read, described),
        values: read === null ? [] : valuesOfField(read, snapshot, open).map((value) => value.name),
      }));
    });
    // The fields without a file. The snapshot knows the key of one that something refers to.
    const keys = new Set(parts.map((part) => part.key));
    for (const field of left.values()) {
      if (known === null) break;
      const own = buildKey({ type: 'CustomField', fullName: `${known.name}.${field.name}` });
      const attributes = { ...fieldAttributes(null, { by: known.by, field }), values: [] };
      items.push({ key: keys.has(own) ? own : null, name: field.name, line: null, attributes });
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
        attributes: {
          type: entry.text('type'),
          content: entry.text('content'),
          formFactor: entry.text('formFactor'),
          ...entry.others(),
        },
      })),
    },
    ...OTHER_SECTIONS.map(([name, type]) => listed(name, type, otherAttributes)),
  ];

  const customSettingsType = facts?.text('customSettingsType') ?? null;
  const attributes = {
    kind: customSettingsType === null ? kindOf(folded) : 'custom-setting',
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
  // The parts that stand in the file of the object are components of their own, and the sections name them.
  for (const [element, type] of Object.entries(PARTS_OF_OBJECT)) {
    const named = new Set(ofType(type).map((part) => own(parseKey(part.key).name)));
    for (const entry of facts?.each(element) ?? []) {
      if (named.has(foldName(own(entry.peek('fullName') ?? '')))) entry.take();
    }
  }

  let { notShown } = component;
  if (notShown?.reason === 'not-held' && known !== null) {
    notShown = {
      ...notShown,
      message: `No file of the snapshot defines it, so its settings are not known. Its fields that have no file are ${SAID_BY[known.by]}.`,
    };
  }
  const [first] = failed;
  if (notShown === null && first !== undefined) {
    const more = failed.length === 1 ? 'One of its parts' : `${String(failed.length)} of its parts`;
    notShown = { ...first, message: `${more} cannot be read. The first: ${first.message}` };
  }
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
  const attributes = fieldAttributes(facts, described);
  const items = facts === null ? [] : valuesOfField(facts, snapshot, open);
  let { notShown } = component;
  if (notShown?.reason === 'not-held' && described !== null) {
    notShown = {
      ...notShown,
      message: `No file of the snapshot defines it. Its type and what it points at are ${SAID_BY[described.by]}.`,
    };
  }
  return { ...viewOf(component), notShown, attributes, sections: [{ name: 'values', items }] };
}

function recordTypeView(component: ObjectToShow, facts: Facts): ComponentView {
  const attributes = recordTypeAttributes(facts);
  const items = facts.each('picklistValues').map((entry): ShownItem => {
    const values = entry.each('values').map((value) => ({
      name: value.text('fullName') ?? '',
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
      attributes: {
        isRequired: entry.flag('isRequired'),
        isFieldManaged: entry.flag('isFieldManaged'),
        ...entry.others(),
      },
    })),
  }));
  return { ...viewOf(component), attributes, sections };
}

function recordView(component: ObjectToShow, facts: Facts): ComponentView {
  const attributes = recordAttributes(facts);
  const items = facts.each('values').map((entry) => {
    const name = entry.text('field') ?? '';
    return { key: null, name, line: entry.line, attributes: { ...entry.value('value', name), ...entry.others() } };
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
