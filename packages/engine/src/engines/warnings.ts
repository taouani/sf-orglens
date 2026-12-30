/**
 * Which warnings of the analysis of a snapshot can bear on an impact answer (decision record 0074). A warning says
 * that names of a component were not turned into references, or that a component was not read. A reference that is
 * missing that way can be missing from an answer only where the walk could have gone along it.
 *
 * For what a component refers to, that is a reference from a component the walk went from: the component, what it
 * contains, a result, or an element of a flow it found. For what refers to a component, it is a reference to a
 * component of the answer from a component the walk does not start from: what the start names is never what refers
 * to it. Of most warnings it is not known what the names could be. A `PATH_NOT_FOLLOWED` keeps them: each is a field,
 * or the relationship of a field, of an object nothing says. `endsAt` says whether the path ends at a field or at the
 * object of a record that an element of a flow writes or deletes, and each field of such an element has a warning of
 * its own. A flow can compare `RecordType.DeveloperName` at the end of a path with the name of a record type. So such a
 * warning bears on an answer that holds a field whose name the names can be, a record type where the names hold
 * `RecordType`, or an object where the path ends at one, and on no other. A text of Apex that a class takes from the
 * map of every object it keeps names an object, and its warning ends at `object` too (decision record 0112): its names
 * are names of objects, which the rule reads as names of fields, as it reads any other, so that it bears more widely
 * than it needs to. The address of a request of Apex that is not known can name a named credential and nothing else
 * (decision record 0097): its warning ends at `credential`, and bears on an answer that holds a named credential. One
 * that kept twenty names, which may be fewer than the path has, bears on every answer, and so does one that says
 * nothing of its end: an analysis made before record 0074 kept no warning for a field of an element behind such a
 * record.
 *
 * A `REFERENCE_MISSED` that is a warning, from a type an answer counts as not analysed, names both ends of the
 * reference the analysis lacks (decision record 0100). The row of the API names whole components, so it bears on an
 * answer of what refers to a component that holds its target or a part of it, and on one of what a component refers
 * to that holds the component it is from or a part of it.
 *
 * A `NOT_LISTED` names a component the org did not list and a component of the snapshot that Salesforce reports it to
 * refer to (decision record 0226). The snapshot does not hold the first, so no walk goes from it: it bears on an
 * answer of what refers to a component that holds its target or a part of it, and on no answer of what a component
 * refers to. One of a type, which names no component, says that Salesforce may report more such components than the
 * reading holds: it bears on every answer of what refers to a component.
 *
 * A warning that says that Salesforce hides the code of a component bears as any other of which nothing says what the
 * names could be. An answer counts it apart from the warnings (`hiddenCodeOf`, decision record 0252): nothing can be
 * corrected for it.
 */
import type { ComponentKey } from '../core/keys.ts';
import { fieldsANameCanBe, MOST_NAMES_SHOWN } from '../extraction/raw-references.ts';
import { byCodeUnit } from '../sources/tree.ts';
import type { AnalysisWarning } from '../store/snapshots.ts';

/** What of a walk says which warnings can bear on its answer. */
export interface WalkedFrom {
  readonly start: readonly ComponentKey[];
  readonly through: readonly ComponentKey[];
  readonly results: readonly { readonly key: ComponentKey }[];
}

/** The components of a type whose code Salesforce hides, because they are of a managed package. */
export interface HiddenCode {
  readonly type: string;
  readonly components: number;
}

/** The components whose code is hidden, by the key each of their warnings names, counted per type and sorted by it. */
export function hiddenCodeOf(keys: readonly (string | null)[]): HiddenCode[] {
  const counted = new Map<string, number>();
  for (const key of new Set(keys)) if (key !== null) counted.set(typeOf(key), (counted.get(typeOf(key)) ?? 0) + 1);
  return [...counted].map(([type, components]) => ({ type, components })).sort((a, b) => byCodeUnit(a.type, b.type));
}

const typeOf = (key: string): string => key.slice(0, key.indexOf(':'));
/** The whole component of a key, as a row of the Dependency API names it: a class, not a method of it. */
const whole = (key: string): string => (key.includes('#') ? key.slice(0, key.indexOf('#')) : key);
/** The name of a field without its object, as the key folds it: `CustomField:invoice__c.amount__c` gives `amount__c`. */
const fieldNameOf = (key: string): string => key.slice(key.lastIndexOf('.') + 1);

/** The warnings that can bear on an answer of a walk in the direction that is given, in their order. */
export function warningsThatBear<T extends AnalysisWarning>(
  warnings: readonly T[],
  walk: WalkedFrom,
  direction: 'incoming' | 'outgoing',
): T[] {
  if (warnings.length === 0) return [];
  const heldKeys = (): string[] => [...walk.start, ...walk.through, ...walk.results.map((result) => result.key)];
  if (direction === 'outgoing') {
    const held = new Set<string>(heldKeys());
    const wholes = new Set([...held].map(whole));
    return warnings.filter(
      (warning) =>
        warning.code !== 'NOT_LISTED' &&
        (warning.componentKey === null ||
          held.has(warning.componentKey) ||
          (warning.missedTo !== undefined && wholes.has(warning.componentKey))),
    );
  }
  const start = new Set<string>(walk.start);
  // What the answer holds is looked at only for a warning whose names say what it can be about.
  let holds:
    | {
        readonly anObject: boolean;
        readonly aRecordType: boolean;
        readonly aCredential: boolean;
        readonly fields: Set<string>;
      }
    | undefined;
  const answer = (): NonNullable<typeof holds> => {
    if (holds !== undefined) return holds;
    const keys = heldKeys();
    holds = {
      anObject: keys.some((key) => typeOf(key) === 'CustomObject'),
      aRecordType: keys.some((key) => typeOf(key) === 'RecordType'),
      aCredential: keys.some((key) => typeOf(key) === 'NamedCredential'),
      fields: new Set(keys.filter((key) => typeOf(key) === 'CustomField').map(fieldNameOf)),
    };
    return holds;
  };
  let wholes: Set<string> | undefined;
  return warnings.filter((warning) => {
    if (warning.componentKey !== null && start.has(warning.componentKey)) return false;
    if (warning.missedTo !== undefined) {
      wholes ??= new Set(heldKeys().map(whole));
      return wholes.has(warning.missedTo);
    }
    // One of a type is about every component such a component can refer to. Any other that an analysis kept without
    // its target says nothing an answer can be held against.
    if (warning.code === 'NOT_LISTED') return warning.notListed?.name === null;
    const { notFollowed: names, endsAt } = warning;
    if (warning.code !== 'PATH_NOT_FOLLOWED' || names === null || endsAt === null) return true;
    if (names.length >= MOST_NAMES_SHOWN) return true;
    const { anObject, aRecordType, aCredential, fields } = answer();
    return (
      (endsAt === 'object' && anObject) ||
      (endsAt === 'credential' && aCredential) ||
      names.some((name) => {
        const can = fieldsANameCanBe(name);
        return (aRecordType && can.includes('recordtype')) || can.some((field) => fields.has(field));
      })
    );
  });
}
