/**
 * How the scorer compares the names of a key with those of a report: without regard to case, by API name or by label.
 */
import { buildKey, foldName } from '../../../packages/engine/src/core/keys.ts';

/** The labels a report holds, by the key of what they are the labels of (`labelKey`). */
export type Labels = Readonly<Record<string, string>>;

/** The key a report files a label under: of a component, an object, a field, or a value of a field. */
export function labelKey(type: string, fullName: string, value?: string): string {
  return buildKey({ type, fullName, ...(value === undefined ? {} : { subs: [{ kind: 'value', name: value }] }) });
}

const sameName = (one: string, other: string): boolean => foldName(one.trim()) === foldName(other.trim());

/** Whether a name of a key means the thing with this API name, or with the label filed under one of these keys. */
function means(name: string, apiName: string, labels: Labels, keys: readonly string[]): boolean {
  return (
    sameName(name, apiName) ||
    keys.some((key) => {
      const label = labels[key];
      return label !== undefined && sameName(name, label);
    })
  );
}

/**
 * Whether a name of a key means a component of a report. The name of a workflow rule and of an approval process holds
 * its object (`Dispute__c.Dispute_Desk`), and people leave it out, so the name after the object counts too.
 */
export function meansComponent(name: string, component: string, labels: Labels): boolean {
  const key = component.split('#', 1)[0] ?? component;
  const apiName = key.slice(key.indexOf(':') + 1);
  const afterObject = apiName.slice(apiName.indexOf('.') + 1);
  return means(name, apiName, labels, [key]) || sameName(name, afterObject);
}

export const meansObject = (name: string, object: string, labels: Labels): boolean =>
  means(name, object, labels, [labelKey('CustomObject', object)]);

const meansField = (name: string, object: string, field: string, labels: Labels): boolean =>
  means(name, field, labels, [labelKey('CustomField', `${object}.${field}`)]);

const meansValue = (name: string, object: string, field: string, value: string, labels: Labels): boolean =>
  means(name, value, labels, value === '' ? [] : [labelKey('CustomField', `${object}.${field}`, value)]);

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

/** The ways to write the record type of a record. They all mean the same field. */
const RECORD_TYPE = ['recordtype', 'recordtypeid', 'recordtype.developername', 'recordtype.name'];

/**
 * A selecting field and its value. A field with no object is one of the main record. The record type of the main record
 * is one field, however it is written.
 */
export function selecting(mainRecord: string, name: string, value: string): FieldValue {
  const withoutMain = foldName(name).startsWith(`${foldName(mainRecord)}.`) ? name.slice(mainRecord.length + 1) : name;
  if (RECORD_TYPE.includes(foldName(withoutMain))) return { object: 'RecordType', field: 'DeveloperName', value };
  const dot = withoutMain.indexOf('.');
  return dot < 0
    ? { object: mainRecord, field: withoutMain, value }
    : { object: withoutMain.slice(0, dot), field: withoutMain.slice(dot + 1), value };
}

/** The types an approver can be of. The path of a variant names an approver without its type. */
const APPROVER_TYPES = ['PermissionSet', 'Profile', 'Role', 'Queue', 'Group'];

/** Whether a name in the path of a key means an approver in the path of a report. */
export const meansApprover = (name: string, approver: string, labels: Labels): boolean =>
  means(name, approver, labels, approver === '' ? [] : APPROVER_TYPES.map((type) => labelKey(type, approver)));
