/**
 * How the scorer compares the names of a key with those of a report: without regard to case, by API name or by label.
 */
import { EngineError } from '../../../packages/engine/src/core/errors.ts';
import { buildKey, foldName } from '../../../packages/engine/src/core/keys.ts';
import type { StartKind } from './report.ts';

/** The labels a report holds, by the key of what they are the labels of (`labelKey`). */
export type Labels = Readonly<Record<string, string>>;

/**
 * The key a report files a label under: of a component, an object, a field, or a value of a field. A record type is a
 * component, `RecordType:waiver__c.courtesy`. It throws for a name the engine makes no key of, such as one with a line
 * end in it.
 */
export function labelKey(type: string, fullName: string, value?: string): string {
  return buildKey({ type, fullName, ...(value === undefined ? {} : { subs: [{ kind: 'value', name: value }] }) });
}

/** The label a report holds of this, if any. A name the engine makes no key of can have none. */
function labelOf(labels: Labels, type: string, fullName: string, value?: string): string | undefined {
  try {
    return labels[labelKey(type, fullName, value)];
  } catch (error) {
    if (error instanceof EngineError && error.code === 'KEY_INVALID') return undefined;
    throw error;
  }
}

const sameName = (one: string, other: string): boolean => foldName(one.trim()) === foldName(other.trim());

/** Whether a name of a key means the thing with this API name, or with one of these labels. */
const means = (name: string, apiName: string, ...labels: readonly (string | undefined)[]): boolean =>
  sameName(name, apiName) || labels.some((label) => label !== undefined && sameName(name, label));

/** The types of the components that are routed or escalated by rules. No finder reads them yet. */
const RULES = ['AssignmentRule', 'AssignmentRules', 'AutoResponseRule', 'AutoResponseRules'];
const ESCALATIONS = ['EscalationRule', 'EscalationRules'];
const COMPONENTS = ['LightningComponentBundle', 'AuraDefinitionBundle'];

/**
 * The types a component can be of where a start of a key has this kind. So a page is not taken for the class of the
 * same name. A button can stand in front of anything it opens or runs, so its kind says the least.
 */
const TYPES_OF_KIND: Readonly<Record<StartKind, readonly string[]>> = {
  'screen-flow': ['Flow'],
  component: COMPONENTS,
  page: ['ApexPage'],
  api: ['ApexClass'],
  'record-change': ['Flow', 'WorkflowRule', 'ApexTrigger', ...RULES, ...ESCALATIONS],
  button: ['ApprovalProcess', 'Flow', ...COMPONENTS, 'ApexPage', 'ApexClass', 'QuickAction', 'WebLink'],
  schedule: ['Flow', 'ApexClass', 'WorkflowRule', ...ESCALATIONS],
};

/** The key of the component itself, for one of its parts too, such as a method of a class. */
export const wholeComponent = (component: string): string => component.split('#', 1)[0] ?? component;

/**
 * The name of a workflow rule and of an approval process holds its object (`Dispute__c.Dispute_Desk`), and people leave
 * it out. This is the name after the object, or the whole name where there is none.
 */
const afterObject = (apiName: string): string => apiName.slice(apiName.indexOf('.') + 1);

/**
 * Whether a name of a key means a component of a report. With the kind of the start the key gives it for, only a
 * component of a type that can stand behind that kind.
 */
export function meansComponent(name: string, component: string, labels: Labels, kind?: StartKind): boolean {
  const key = wholeComponent(component);
  const colon = key.indexOf(':');
  if (kind !== undefined && !TYPES_OF_KIND[kind].includes(key.slice(0, colon))) return false;
  const apiName = key.slice(colon + 1);
  return means(name, apiName, labels[key]) || sameName(name, afterObject(apiName));
}

/** Whether two names of a key can mean one component, by `meansComponent` and as far as names tell without labels. */
export const canMeanTheSame = (one: string, other: string): boolean =>
  sameName(one, other) || sameName(one, afterObject(other)) || sameName(afterObject(one), other);

export const meansObject = (name: string, object: string, labels: Labels): boolean =>
  means(name, object, labelOf(labels, 'CustomObject', object));

const meansField = (name: string, object: string, field: string, labels: Labels): boolean =>
  means(name, field, labelOf(labels, 'CustomField', `${object}.${field}`));

/** The ways to write the record type of a record. They all mean the same field, and `selecting` writes the first. */
const RECORD_TYPE = ['RecordType', 'RecordTypeId', 'RecordType.DeveloperName', 'RecordType.Name'];
const isRecordType = (field: string): boolean => RECORD_TYPE.some((one) => sameName(one, field));

/** A value of the field that holds the record type is a component of its own, and has its label there. */
const meansValue = (name: string, object: string, field: string, value: string, labels: Labels): boolean =>
  means(
    name,
    value,
    isRecordType(field)
      ? labelOf(labels, 'RecordType', `${object}.${value}`)
      : labelOf(labels, 'CustomField', `${object}.${field}`, value),
  );

/** A field with a value, as an outcome or as something a variant is selected by. */
export interface FieldValue {
  readonly object: string;
  readonly field: string;
  readonly value: string;
}

/** Whether a field and value of a key mean those of a report. */
export const meansFieldValue = (named: FieldValue, found: FieldValue, labels: Labels): boolean =>
  meansObject(named.object, found.object, labels) &&
  meansField(named.field, found.object, found.field, labels) &&
  meansValue(named.value, found.object, found.field, found.value, labels);

/** One text for each field with its value, whatever its case, to tell two of them apart. */
export const foldedValue = ({ object, field, value }: FieldValue): string =>
  foldName(JSON.stringify([object, field, value]));

/**
 * A selecting field and its value. A field with no object is one of the main record. The record type of a record is one
 * field, however it is written.
 */
export function selecting(mainRecord: string, name: string, value: string): FieldValue {
  const field = (object: string, written: string): FieldValue => ({
    object,
    field: isRecordType(written) ? 'RecordType' : written,
    value,
  });
  const dot = name.indexOf('.');
  if (dot < 0 || isRecordType(name)) return field(mainRecord, name);
  return field(name.slice(0, dot), name.slice(dot + 1));
}

/** The types an approver can be of. The path of a variant names an approver without its type. */
const APPROVER_TYPES = ['PermissionSet', 'Profile', 'Role', 'Queue', 'Group'];

/** Whether a name in the path of a key means an approver in the path of a report. */
export const meansApprover = (name: string, approver: string, labels: Labels): boolean =>
  means(name, approver, ...APPROVER_TYPES.map((type) => labelOf(labels, type, approver)));
