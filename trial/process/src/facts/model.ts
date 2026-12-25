/**
 * What the facts of flows, workflow rules, approval processes and Apex come down to: effects, which change a record,
 * and listeners, which a changed record sets off. `links.ts` says which effect sets off which listener.
 */
import { buildKey, parseKey, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { CONFIDENCE_TIERS, type ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import type { Condition, Known } from './conditions.ts';
import { foldName } from './folded.ts';
import type { Value } from './values.ts';

/** Where a fact stands. */
export interface Place {
  readonly component: ComponentKey;
  readonly path: string;
  readonly line: number;
}

/** What happens to a record. A platform event that is published counts as a record that is created. */
export type RecordEvent = 'create' | 'update' | 'delete' | 'undelete';

/** A field that is set. */
export interface FieldWrite {
  readonly field: ComponentKey;
  /**
   * The name of the field, as the file writes it. Where the record type is set by its name, there is a second write with
   * the path `RecordType.DeveloperName` beside the one of `RecordTypeId`.
   */
  readonly path: string;
  /**
   * What the field can be set to: one value, or one of several where that depends on the way the automation takes. Empty
   * where nobody has looked for the value, as for a write of Apex before the package that reads those.
   */
  readonly values: readonly Value[];
  /** Whether it is set on every way to the effect. */
  readonly always: boolean;
  /** Where the value is given, where that is another place than the one of the effect. */
  readonly place?: Place;
  /** How sure it is that the effect holds the field, where that can be less sure than the effect: in Apex. */
  readonly tier?: ConfidenceTier;
}

/**
 * How an effect reaches the record.
 *
 * - `own`: it saves records by itself, and everything that listens to such a save hears it.
 * - `before`: it sets fields of the record that is being saved, before that is stored.
 * - `after`: it changes the record that is being saved once that is stored, as a field update of a workflow rule does.
 */
type Save = 'own' | 'before' | 'after';

/**
 * Something that changes records in one save: an element of a flow, the field updates that a workflow rule or an answer
 * in an approval process starts, a statement of Apex.
 */
export interface Effect {
  /** The element of the flow, the workflow rule, the approval process or the method. */
  readonly from: ComponentKey;
  readonly place: Place;
  readonly by: 'flow' | 'workflow-rule' | 'approval-process' | 'apex';
  /** `null` where the snapshot does not say which object the record is of. */
  readonly object: ComponentKey | null;
  /** What happens to the record. More than one where that is only known at run time, as for an upsert. */
  readonly events: readonly RecordEvent[];
  readonly save: Save;
  readonly fields: readonly FieldWrite[];
  /** Whether `fields` is all it sets. */
  readonly complete: boolean;
  /** Whether it changes the record that set the automation off. */
  readonly ofTrigger: boolean;
  /** What has to hold for the automation to come to it, as far as its conditions say so. */
  readonly when: Condition;
  /** What fields of the record hold before the effect, by their folded names, where a condition says it. */
  readonly before: ReadonlyMap<string, Known>;
  /** Whether it comes later than the change that set the automation off, as on a scheduled path. */
  readonly later: boolean;
  /** Whether workflow rules are looked at again after it. Only a field update can ask for that. */
  readonly reevaluates: boolean;
  /** The tier of the stored reference that names the object. */
  readonly tier: ConfidenceTier;
}

/** Automation that a record sets off. */
export interface Listener {
  readonly component: ComponentKey;
  readonly place: Place;
  /** `process` is a process of Process Builder. */
  readonly by: 'flow' | 'process' | 'workflow-rule' | 'trigger';
  readonly object: ComponentKey;
  readonly events: readonly RecordEvent[];
  /** Whether it runs before the record is stored. A trigger can do both. */
  readonly runs: readonly ('before' | 'after')[];
  /** The condition under which it runs. That of a trigger is in its code, which is not read. */
  readonly condition: Condition;
  /** Its place among the flows of its object that run at the same moment, as its file gives it. */
  readonly order: number | null;
  readonly tier: ConfidenceTier;
}

/** The weakest of some tiers. */
export const weakest = (...tiers: readonly ConfidenceTier[]): ConfidenceTier =>
  CONFIDENCE_TIERS[Math.max(0, ...tiers.map((one) => CONFIDENCE_TIERS.indexOf(one)))] ?? 'possible';

/** A key of something a file names, or `null` where the name cannot be one. */
export function keyOf(type: string, fullName: string, element?: string): ComponentKey | null {
  try {
    return buildKey({
      type,
      fullName,
      ...(element === undefined ? {} : { subs: [{ kind: 'element', name: element }] }),
    });
  } catch {
    return null;
  }
}

/** The folded name in a key: `waiver__c` of `CustomObject:waiver__c`. */
export function nameIn(key: ComponentKey): string {
  let name = namesInKeys.get(key);
  if (name === undefined) namesInKeys.set(key, (name = parseKey(key).name));
  return name;
}
const namesInKeys = new Map<ComponentKey, string>();

/** The key of a field of an object, from the name of the field. `null` for a path through a relationship. */
export function fieldOf(object: ComponentKey, path: string): ComponentKey | null {
  let ofObject = fieldsByPath.get(object);
  if (ofObject === undefined) fieldsByPath.set(object, (ofObject = new Map<string, ComponentKey | null>()));
  let field = ofObject.get(path);
  if (field === undefined) ofObject.set(path, (field = keyOfField(object, path)));
  return field;
}
/** The keys that were asked for, by the object and the path. A key is made and checked in many steps. */
const fieldsByPath = new Map<ComponentKey, Map<string, ComponentKey | null>>();
function keyOfField(object: ComponentKey, path: string): ComponentKey | null {
  // The record type of a record is one field, whether its id or its name is meant.
  const name = /^RecordType\./i.test(path) ? 'RecordTypeId' : path;
  return name.includes('.') ? null : keyOf('CustomField', `${nameIn(object)}.${foldName(name)}`);
}

/** Objects that say how an org is set up. Code reads them on its way to the records it is about. */
const SETUP: ReadonlySet<string> = new Set([
  'emailtemplate',
  'group',
  'groupmember',
  'holiday',
  'organization',
  'orgwideemailaddress',
  'permissionsetassignment',
  'profile',
  'recordtype',
  'user',
  'userrole',
]);
export const isSetup = (object: ComponentKey): boolean => SETUP.has(nameIn(object));
