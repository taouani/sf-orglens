/**
 * What a flow can know of the Apex actions of a snapshot (work package 8 of the Phase 3 plan, decision record 0102).
 *
 * An Apex action of a flow names a class. Salesforce runs the one method of the class that is `@InvocableMethod`,
 * hands it a list of requests and takes a list of results back. Where a request or a result is a class, its
 * variables that are `@InvocableVariable` are the parameters of the action, which a flow sets and reads by their
 * names. Where the method takes or gives a list of something else, such as `List<Id>`, the action has one
 * parameter, which is no component.
 */

import { foldName, parentKey, type ComponentKey } from '../core/keys.ts';
import type { ApexPart, ApexTypes } from './apex.ts';
import type { TypeRef } from './apex-syntax.ts';

/** An invocable variable of the class of the requests or of the results of an action. */
export interface InvocableVariable {
  readonly key: ComponentKey;
  /**
   * Its type, where it is one name without arguments and brackets, such as `Invoice__c`, `SObject` or `String`,
   * and without `Schema.`. `null` for a list, a map or an array, of which a flow names no field.
   */
  readonly type: string | null;
}

/** The action of a class. */
export interface InvocableAction {
  /** The invocable method of the class. */
  readonly method: ComponentKey;
  /** The invocable variables of the class of the requests, by folded name. Empty where it is no class. */
  readonly inputs: ReadonlyMap<string, InvocableVariable>;
  /** The invocable variables of the class of the results, by folded name. Empty where it is no class. */
  readonly outputs: ReadonlyMap<string, InvocableVariable>;
}

/** The actions of the classes of a snapshot, by the key of the class. */
export type InvocableActions = ReadonlyMap<ComponentKey, InvocableAction>;

/** A class or a trigger of the snapshot with its members, as the analysis of Apex reads them. */
interface Unit {
  readonly key: ComponentKey;
  readonly type: 'ApexClass' | 'ApexTrigger';
  readonly parts: readonly { readonly key: ComponentKey; readonly part: ApexPart }[];
}

/** The type of the elements of a list: `T` of `List<T>` and of `T[]`. `undefined` for any other type. */
function elementOf(type: TypeRef | undefined): TypeRef | undefined {
  if (type === undefined) return undefined;
  if (type.array > 0) return type.array === 1 ? { ...type, array: 0 } : undefined;
  const words = type.name.replace(/\s+/g, '').split('.').map(foldName);
  const isList = words.length === 1 ? words[0] === 'list' : words.length === 2 && words.join('.') === 'system.list';
  return isList && type.args.length === 1 ? type.args[0] : undefined;
}

/** The type of a variable as `InvocableVariable` keeps it. */
function typeOf(type: TypeRef): string | null {
  if (type.args.length > 0 || type.array > 0) return null;
  const name = type.name.replace(/\s+/g, '');
  return /^schema\./i.test(name) ? name.slice('schema.'.length) : name;
}

/**
 * Finds the action of each class of the snapshot that declares exactly one `@InvocableMethod`, as Salesforce
 * allows. A class that declares more does not compile, and has none here. The classes of the requests and the
 * results are found as the code of the class names them (`types`).
 */
export function buildInvocableActions(units: readonly Unit[], types: ApexTypes): InvocableActions {
  /** The invocable variables of each class and inner class of the snapshot, by its key. */
  const variables = new Map<ComponentKey, Map<string, InvocableVariable>>();
  for (const unit of units) {
    for (const { key, part } of unit.parts) {
      const { syntax } = part;
      if (syntax.kind !== 'var' && syntax.kind !== 'property') continue;
      if (!syntax.member.annotations.includes('invocablevariable')) continue;
      const of = parentKey(key);
      if (of === undefined) continue;
      const name = syntax.kind === 'var' ? syntax.declarator.name.text : syntax.member.name.text;
      const byName = variables.get(of) ?? new Map<string, InvocableVariable>();
      if (!byName.has(foldName(name))) byName.set(foldName(name), { key, type: typeOf(syntax.member.type) });
      variables.set(of, byName);
    }
  }
  const variablesOf = (type: TypeRef | undefined, unit: ComponentKey): ReadonlyMap<string, InvocableVariable> => {
    const element = elementOf(type);
    const found = element === undefined ? undefined : types.find(element.name, unit);
    return (found?.to === null || found === undefined ? undefined : variables.get(found.to)) ?? new Map();
  };

  const actions = new Map<ComponentKey, InvocableAction>();
  for (const unit of units) {
    if (unit.type !== 'ApexClass') continue;
    const invocable = unit.parts.flatMap(({ key, part }) =>
      part.syntax.kind === 'method' &&
      part.syntax.member.annotations.includes('invocablemethod') &&
      parentKey(key) === unit.key
        ? [{ key, member: part.syntax.member }]
        : [],
    );
    const [one] = invocable;
    if (one === undefined || invocable.length > 1) continue;
    actions.set(unit.key, {
      method: one.key,
      inputs: variablesOf(one.member.params[0]?.type, unit.key),
      outputs: variablesOf(one.member.returns, unit.key),
    });
  }
  return actions;
}
