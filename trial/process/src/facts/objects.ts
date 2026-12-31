/**
 * What the files of objects say of the values a field can have: picklists, record types, paths and tracked history, with
 * the labels a user sees. The type of a standard field, which often no file gives, comes from the description of its
 * object.
 *
 * Of an object, a field and a record type only this is read. Their other settings, such as who may see a record, say
 * nothing of a process and are not counted.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { StoredComponent, StoredSnapshot } from '../snapshot.ts';
import { momentOf, type Known } from './conditions.ts';
import type { Files } from './files.ts';
import { foldName } from './folded.ts';
import { fieldOf, keyOf, nameIn, type Place } from './model.ts';
import { Part } from './part.ts';
import { ADDRESS, withoutAddresses } from './values.ts';

export interface PicklistValue {
  /** The name that is stored in a record, and that automation compares with. */
  readonly name: string;
  readonly label: string | null;
  /** A value that is not active stays in the records that have it, and nobody can choose it. */
  readonly active: boolean;
  readonly isDefault: boolean;
  /** Whether it closes the record, which a standard value set says of a case, an opportunity or a task. */
  readonly closed: boolean;
}

type FieldKind = 'picklist' | 'checkbox' | 'number' | 'other';

export interface FieldFacts {
  readonly key: ComponentKey;
  readonly object: ComponentKey;
  /** The name, without that of the object. */
  readonly name: string;
  readonly label: string | null;
  /** `null` where nothing in the snapshot says the type, as for a field of a managed package. */
  readonly kind: FieldKind | null;
  /** The values of a picklist in their order. `null` where no file of the snapshot gives them. */
  readonly values: readonly PicklistValue[] | null;
  /** Whether Salesforce keeps the history of its values. */
  readonly tracked: boolean;
  /** Whether a formula, a roll-up or a number of Salesforce gives its value, and no automation. */
  readonly computed: boolean;
  /**
   * What it holds in a new record for which nobody sets it: nothing, or its default, which the source gives and which
   * does not reach a record on every way. `null` where that is not known.
   */
  readonly unset: Known | null;
  /** The objects whose records it names, where it is a lookup or a master-detail field. */
  readonly leadsTo: readonly ComponentKey[];
  /** Whether its record is a detail of the one it names, which a master-detail field says. */
  readonly isDetail: boolean;
  /** The file of the field. `null` for a standard field without one. */
  readonly place: Place | null;
}

export interface RecordTypeFacts {
  readonly key: ComponentKey;
  readonly object: ComponentKey;
  readonly name: string;
  readonly label: string | null;
  readonly active: boolean;
  /** The values of each picklist that it allows, by the key of the field. */
  readonly values: ReadonlyMap<ComponentKey, readonly string[]>;
  readonly place: Place;
}

export interface PathFacts {
  readonly key: ComponentKey;
  readonly label: string | null;
  readonly active: boolean;
  readonly object: ComponentKey;
  readonly field: ComponentKey;
  /** The name of the record type it is for. `null` for the records without one. */
  readonly recordType: string | null;
  readonly steps: readonly {
    readonly value: string;
    readonly fields: readonly ComponentKey[];
    readonly line: number;
  }[];
  readonly place: Place;
}

export interface ObjectFacts {
  readonly key: ComponentKey;
  readonly name: string;
  readonly label: string | null;
  /** Whether it is a custom setting: its rows say how the org is set up, and are no records that somebody works on. */
  readonly isSetting: boolean;
  readonly place: Place | null;
}

/**
 * The fields that have the values of a standard value set, by the name of the set. No file says it: the Metadata API
 * documents it. A set that is not here is counted.
 */
export const STANDARD_VALUE_SETS: Readonly<Record<string, readonly string[]>> = {
  AccountOwnership: ['Account.Ownership'],
  AccountRating: ['Account.Rating', 'Lead.Rating'],
  AccountType: ['Account.Type'],
  AssetStatus: ['Asset.Status'],
  CampaignMemberStatus: ['CampaignMember.Status'],
  CampaignStatus: ['Campaign.Status'],
  CampaignType: ['Campaign.Type'],
  CaseOrigin: ['Case.Origin'],
  CasePriority: ['Case.Priority'],
  CaseReason: ['Case.Reason'],
  CaseStatus: ['Case.Status'],
  CaseType: ['Case.Type'],
  ContractStatus: ['Contract.Status'],
  EntitlementType: ['Entitlement.Type'],
  FulfillmentStatus: ['FulfillmentOrder.Status'],
  IdeaStatus: ['Idea.Status'],
  Industry: ['Account.Industry', 'Lead.Industry'],
  LeadSource: ['Account.AccountSource', 'Contact.LeadSource', 'Lead.LeadSource', 'Opportunity.LeadSource'],
  LeadStatus: ['Lead.Status'],
  OpportunityStage: ['Opportunity.StageName'],
  OpportunityType: ['Opportunity.Type'],
  OrderStatus: ['Order.Status'],
  OrderSummaryStatus: ['OrderSummary.Status'],
  OrderType: ['Order.Type'],
  Product2Family: ['Product2.Family'],
  QuoteStatus: ['Quote.Status'],
  ReturnOrderStatus: ['ReturnOrder.Status'],
  Salutation: ['Contact.Salutation', 'Lead.Salutation'],
  ServiceAppointmentStatus: ['ServiceAppointment.Status'],
  ServiceContractApprovalStatus: ['ServiceContract.ApprovalStatus'],
  SolutionStatus: ['Solution.Status'],
  TaskPriority: ['Task.Priority'],
  TaskStatus: ['Task.Status'],
  TaskType: ['Task.Type'],
  WorkOrderLineItemStatus: ['WorkOrderLineItem.Status'],
  WorkOrderPriority: ['WorkOrder.Priority', 'WorkOrderLineItem.Priority'],
  WorkOrderStatus: ['WorkOrder.Status'],
};
/** The field whose values the business process of a record type names, by the object. */
const OF_BUSINESS_PROCESS: Readonly<Record<string, string>> = {
  case: 'Status',
  lead: 'Status',
  opportunity: 'StageName',
  solution: 'Status',
};

/** The kinds of a field, by its type in a file and in a description. Any other type is `other`. */
const KINDS_OF_FIELD: Readonly<Record<string, FieldKind>> = {
  picklist: 'picklist',
  checkbox: 'checkbox',
  boolean: 'checkbox',
  number: 'number',
  currency: 'number',
  percent: 'number',
  double: 'number',
  int: 'number',
  long: 'number',
};
const COMPUTED: ReadonlySet<string> = new Set(['autonumber', 'summary']);

/** A name in a record type, where a character such as a slash is encoded: `In%2FOut`. */
function decoded(name: string): string {
  try {
    return withoutAddresses(decodeURIComponent(name));
  } catch {
    return name;
  }
}

function valuesIn(part: Part, element: string): PicklistValue[] {
  return part.parts(element).flatMap((one) => {
    const name = one.text('fullName');
    return name === null
      ? []
      : [
          {
            name: decoded(name),
            label: one.text('label'),
            active: one.flag('isActive') !== false,
            isDefault: one.flag('default') === true,
            closed: one.flag('closed') === true,
          },
        ];
  });
}

/** What the file of a field says, before it is brought together with what others say of the field. */
interface FieldFile {
  readonly label: string | null;
  readonly type: string | null;
  readonly values: readonly PicklistValue[] | null;
  /** The global value set it takes its values from. */
  readonly set: string | null;
  readonly tracked: boolean;
  readonly computed: boolean;
  readonly defaultValue: string | null;
}

function readField(part: Part): FieldFile {
  const type = part.text('type');
  // A file from before 2017 has the values in another element.
  const old = part.part('picklist');
  const set = part.part('valueSet');
  const definition = set?.part('valueSetDefinition') ?? null;
  return {
    label: part.text('label'),
    type,
    values: definition !== null ? valuesIn(definition, 'value') : old !== null ? valuesIn(old, 'picklistValues') : null,
    set: set?.text('valueSetName') ?? old?.text('globalPicklist') ?? part.text('globalPicklist'),
    tracked: part.flag('trackHistory') === true,
    computed: part.text('formula') !== null || COMPUTED.has((type ?? '').toLowerCase()),
    defaultValue: part.text('defaultValue'),
  };
}

/** The value of a default that is written out. Any other default is a formula. */
function writtenDefault(formula: string): string | null {
  const text = /^(?:TEXT\()?"([^"]*)"\)?$/i.exec(formula)?.[1] ?? /^'([^']*)'$/.exec(formula)?.[1];
  if (text !== undefined) return text;
  return /^(true|false|-?\d+(\.\d+)?)$/i.test(formula) ? formula.toLowerCase() : null;
}

const RECORD_TYPE = /^RecordType(Id|\.(Id|Name|DeveloperName))$/i;
/** The record type of a record is one field, whether its id, its name or its label is meant. */
export const isRecordType = (path: string): boolean => RECORD_TYPE.test(path);

const NUMBER = /^[-+]?\d+(\.\d+)?$/;
const BOOLEANS: Readonly<Record<string, boolean>> = { true: true, '1': true, false: false, '0': false };

/** The fields of the objects of a snapshot, with their values. */
export class Objects {
  readonly objects = new Map<ComponentKey, ObjectFacts>();
  readonly recordTypes = new Map<ComponentKey, RecordTypeFacts>();
  readonly paths: PathFacts[] = [];
  readonly #files = new Map<ComponentKey, { component: StoredComponent; read: FieldFile }>();
  readonly #sets = new Map<ComponentKey, readonly PicklistValue[]>();
  /** The values of standard fields, from their standard value sets. */
  readonly #standard = new Map<ComponentKey, readonly PicklistValue[]>();
  /** The objects whose file says that no history is kept. */
  readonly #noHistory = new Set<ComponentKey>();
  readonly #described: StoredSnapshot['described'];
  readonly #fields = new Map<ComponentKey, FieldFacts>();
  /** The types that were asked for, as `#typeOf` gives them. */
  readonly #types = new Map<ComponentKey, string | undefined>();
  /** The values that record types make the default of a picklist, by the field. */
  readonly #typeDefaults = new Map<ComponentKey, string[]>();

  constructor(snapshot: Pick<StoredSnapshot, 'components' | 'described'>, files: Files) {
    this.#described = snapshot.described;
    const processes = new Map<ComponentKey, readonly string[]>();
    const ofType = (type: string): StoredComponent[] =>
      [...snapshot.components.values()].filter(({ key }) => key.startsWith(`${type}:`));

    for (const component of ofType('CustomObject')) {
      const { key, name, path } = component;
      const read = files.read(component, ({ document, element }) => {
        const part = new Part(document, element);
        if (part.flag('enableHistory') === false) this.#noHistory.add(key);
        return { label: part.text('label'), isSetting: part.text('customSettingsType') !== null, line: part.line };
      });
      const place = path === null ? null : { component: key, path, line: read?.line ?? 1 };
      this.objects.set(key, { key, name, label: read?.label ?? null, isSetting: read?.isSetting === true, place });
    }
    for (const component of ofType('CustomField')) {
      const read = files.read(component, ({ document, element }) => readField(new Part(document, element)));
      if (read !== null) this.#files.set(component.key, { component, read });
    }
    for (const component of ofType('GlobalValueSet')) {
      const values = files.read(component, ({ document, element }) =>
        valuesIn(new Part(document, element), 'customValue'),
      );
      if (values !== null) this.#sets.set(component.key, values);
    }
    const standard = new Map(Object.entries(STANDARD_VALUE_SETS).map(([name, of]) => [foldName(name), of]));
    for (const component of ofType('StandardValueSet')) {
      const fields = standard.get(foldName(component.name));
      const values = files.read(component, ({ document, element }) =>
        valuesIn(new Part(document, element), 'standardValue'),
      );
      if (values === null) continue;
      if (fields === undefined)
        files.count('element-not-read', 'StandardValueSet', component.key, component.path ?? '');
      for (const field of fields ?? []) {
        const key = keyOf('CustomField', field);
        if (key !== null) this.#standard.set(key, values);
      }
    }
    for (const component of ofType('BusinessProcess')) {
      const values = files.read(component, ({ document, element }) => valuesIn(new Part(document, element), 'values'));
      if (values !== null)
        processes.set(
          component.key,
          values.map(({ name }) => name),
        );
    }
    for (const component of ofType('RecordType')) {
      const read = files.readPart(component, (part) => this.#readRecordType(part, component, processes));
      if (read !== null) this.recordTypes.set(component.key, read);
    }
    for (const component of ofType('PathAssistant')) {
      const read = files.readPart(component, (part) => readPath(part, component));
      if (read !== null) this.paths.push(read);
    }
    // A field without values says so once, and not each time somebody asks for it.
    for (const [key, { component, read }] of this.#files) {
      if (read.set === null || this.#globalSet(read.set) !== undefined) continue;
      const kind = /^\w+?__\w+__gvs$/i.test(read.set) ? 'managed-package' : 'element-not-read';
      files.count(kind, 'CustomField.valueSetName', key, component.path ?? '');
    }
  }

  #globalSet(name: string): readonly PicklistValue[] | undefined {
    // The name can end in `__gvs`, which the file of the set leaves out.
    const names = [name, name.replace(/__gvs$/i, '')];
    return names
      .map((one) => keyOf('GlobalValueSet', one))
      .map((key) => (key === null ? undefined : this.#sets.get(key)))
      .find((one) => one !== undefined);
  }

  #readRecordType(
    part: Part,
    { key, path }: StoredComponent,
    processes: ReadonlyMap<ComponentKey, readonly string[]>,
  ): RecordTypeFacts | null {
    part.aside(['fullName', 'compactLayoutAssignment', 'description']);
    const [objectName = '', name = ''] = [
      nameIn(key).split('.')[0],
      part.text('fullName') ?? nameIn(key).split('.')[1],
    ];
    const object = keyOf('CustomObject', objectName);
    if (object === null) return null;
    const values = new Map<ComponentKey, readonly string[]>();
    for (const one of part.parts('picklistValues')) {
      const field = fieldOf(object, one.text('picklist') ?? '');
      const defaults: string[] = [];
      const allowed = one.parts('values').flatMap((value) => {
        value.aside(value.element.children.map(({ local }) => local));
        const name = value.text('fullName');
        if (name !== null && value.flag('default') === true) defaults.push(decoded(name));
        return name ?? [];
      });
      if (field !== null) values.set(field, allowed.map(decoded));
      if (field !== null) this.#typeDefaults.set(field, [...(this.#typeDefaults.get(field) ?? []), ...defaults]);
    }
    const process = part.text('businessProcess');
    const status = OF_BUSINESS_PROCESS[objectName];
    if (process !== null && status !== undefined) {
      const field = fieldOf(object, status);
      const allowed = processes.get(keyOf('BusinessProcess', `${objectName}.${process}`) ?? key);
      if (field !== null && allowed !== undefined) values.set(field, allowed);
    }
    return {
      key,
      object,
      name: name.slice(name.indexOf('.') + 1),
      label: part.text('label'),
      active: part.flag('active') !== false,
      values,
      place: { component: key, path: path ?? '', line: part.line },
    };
  }

  /** The active record types of an object. */
  typesOf(object: ComponentKey): RecordTypeFacts[] {
    return [...this.recordTypes.values()].filter((one) => one.object === object && one.active);
  }

  /** What is known of a field. Every field that something names has an answer, though nothing may be known of it. */
  field(key: ComponentKey): FieldFacts {
    let field = this.#fields.get(key);
    if (field === undefined) this.#fields.set(key, (field = this.#makeField(key)));
    return field;
  }

  /** The fields that have a file. */
  fieldsWithFiles(): FieldFacts[] {
    return [...this.#files.keys()].map((key) => this.field(key));
  }

  #makeField(key: ComponentKey): FieldFacts {
    const [objectName = '', ...rest] = nameIn(key).split('.');
    const folded = rest.join('.');
    const object = keyOf('CustomObject', objectName) ?? (`CustomObject:${objectName}` as ComponentKey);
    const file = this.#files.get(key);
    const described = this.#described.get(objectName)?.fields.find(({ name }) => foldName(name) === folded);
    const types = [...this.recordTypes.values()].filter((one) => one.object === object && one.values.has(key));
    const standard = this.#standard.get(key);
    const type = (file?.read.type ?? described?.type)?.toLowerCase();
    // A file of a standard field can leave its type out. A list of values is one of a picklist.
    const isList = standard !== undefined || types.length > 0;
    const kind = type === undefined ? (isList ? 'picklist' : null) : (KINDS_OF_FIELD[type] ?? 'other');
    const set = file?.read.set;
    const own = file?.read.values ?? (set == null ? undefined : this.#globalSet(set)) ?? standard;
    // Where only record types name the values, nothing says the labels or the order of all of them.
    const allowed = [...new Set(types.flatMap((one) => one.values.get(key) ?? []))];
    const values =
      own ??
      (allowed.length === 0
        ? null
        : allowed.map((name) => ({ name, label: null, active: true, isDefault: false, closed: false })));
    const name = file === undefined ? (described?.name ?? folded) : file.component.name.split('.').slice(1).join('.');
    const computed = file?.read.computed === true;
    const named = file?.component.attrs['referenceTo'] ?? described?.referenceTo;
    const leadsTo = Array.isArray(named) ? named.flatMap((one) => keyOf('CustomObject', String(one)) ?? []) : [];
    return {
      key,
      object,
      name,
      label: file?.read.label ?? null,
      kind,
      values: kind === 'picklist' ? values : null,
      tracked: file?.read.tracked === true && !this.#noHistory.has(object),
      computed,
      unset:
        file === undefined || computed ? null : unsetValue(file.read, kind, values, this.#typeDefaults.get(key) ?? []),
      leadsTo,
      isDetail: type === 'masterdetail',
      place: file?.component.path == null ? null : { component: key, path: file.component.path, line: 1 },
    };
  }

  /** The name of an object as its file, the org or the engine writes it. Without any of them it is the folded one. */
  nameOf(object: ComponentKey): string {
    const folded = nameIn(object);
    const name = this.objects.get(object)?.name ?? '';
    return name === '' ? (this.#described.get(folded)?.name ?? folded) : name;
  }

  /** The type of a field as its file or the description of the org writes it, in small letters. */
  #typeOf(key: ComponentKey): string | undefined {
    if (!this.#types.has(key)) this.#types.set(key, this.#readType(key));
    return this.#types.get(key);
  }
  #readType(key: ComponentKey): string | undefined {
    const [objectName = '', ...rest] = nameIn(key).split('.');
    const described = this.#described.get(objectName)?.fields.find(({ name }) => foldName(name) === rest.join('.'));
    return (this.#files.get(key)?.read.type ?? described?.type)?.toLowerCase();
  }

  /** Whether a field holds a percentage, which a formula sees as a fraction: 10% is 0.1 there. */
  isPercent(object: ComponentKey, path: string): boolean {
    const key = fieldOf(object, path);
    return key !== null && this.#typeOf(key) === 'percent';
  }

  /** Whether two texts are the same value of a field. `null`: not known. */
  same(object: ComponentKey, path: string, one: string, other: string): boolean | null {
    if (isRecordType(path)) return this.#sameType(object, one, other);
    const key = fieldOf(object, path);
    const { kind, values } = key === null ? { kind: null, values: null } : this.field(key);
    const [first, second] = [momentOf(one), momentOf(other)];
    const type = key === null ? undefined : this.#typeOf(key);
    if (type === 'date' || type === 'datetime' || (kind === null && (first !== null || second !== null))) {
      // Two days or two moments of the ISO form are compared. `1/31/2027` and `TODAY` are days that nothing here reads.
      if (one === other) return true;
      return first !== null && first.form === second?.form && kind !== null ? first.at === second.at : null;
    }
    if (kind === 'checkbox') {
      const [first, second] = [BOOLEANS[one.toLowerCase()], BOOLEANS[other.toLowerCase()]];
      return first === undefined || second === undefined ? null : first === second;
    }
    if (one === other) return true;
    const numbers = NUMBER.test(one) && NUMBER.test(other);
    if (kind === 'number') return numbers ? Number(one) === Number(other) : null;
    // Whether Salesforce tells two texts apart that differ in the case of their letters depends on who compares them.
    if (foldName(one) === foldName(other)) return null;
    if (kind === 'picklist') {
      // An older file can hold the label of a value where its name is meant.
      const labelled = (value: string, label: string): boolean =>
        values?.some(
          (each) => each.name === value && each.label !== null && foldName(each.label) === foldName(label),
        ) === true;
      return labelled(one, other) || labelled(other, one) ? null : false;
    }
    if (kind !== null) return false;
    // Of a field that nothing is known of, two texts can be one number, one date or one answer.
    const booleans = one.toLowerCase() in BOOLEANS && other.toLowerCase() in BOOLEANS;
    return numbers || booleans ? null : false;
  }

  #sameType(object: ComponentKey, one: string, other: string): boolean | null {
    if (one === other) return true;
    const typesNamed = (text: string): RecordTypeFacts[] =>
      [...this.recordTypes.values()].filter(
        (type) =>
          type.object === object &&
          [type.name, type.label ?? type.name].some((name) => foldName(name) === foldName(text)),
      );
    const [first, second] = [typesNamed(one), typesNamed(other)];
    if (first.length !== 1 || second.length !== 1) return null;
    return first[0] === second[0];
  }
}

/** What a field holds in a new record where nobody sets it. */
function unsetValue(
  { defaultValue }: FieldFile,
  kind: FieldKind | null,
  values: readonly PicklistValue[] | null,
  ofTypes: readonly string[],
): Known | null {
  const written = defaultValue === null ? null : writtenDefault(defaultValue);
  if (defaultValue !== null && written === null) return null;
  // A checkbox always holds an answer.
  if (kind === 'checkbox') return [written ?? 'false'];
  if (kind === null) return null;
  // A record type can give a picklist a default of its own, and a new record can be of any record type.
  const defaults = [
    ...new Set([
      ...(written === null ? [] : [written]),
      ...(values ?? []).flatMap((one) => (one.isDefault ? [one.name] : [])),
      ...ofTypes,
    ]),
  ];
  // A picklist whose values are not known can have a default that is not known either, and no address is kept.
  const isKnown = (kind !== 'picklist' || values !== null) && !defaults.some((one) => one.includes(ADDRESS));
  return isKnown ? [...defaults, null] : null;
}

function readPath(part: Part, { key, path }: StoredComponent): PathFacts | null {
  const object = keyOf('CustomObject', part.text('entityName') ?? '');
  const field = object === null ? null : fieldOf(object, part.text('fieldName') ?? '');
  if (object === null || field === null) {
    part.notRead('entityName');
    return null;
  }
  const recordType = part.text('recordTypeName');
  return {
    key,
    label: part.text('masterLabel'),
    active: part.flag('active') === true,
    object,
    field,
    recordType: recordType === null || /^__master__$/i.test(recordType) ? null : recordType,
    steps: part.parts('pathAssistantSteps').map((step) => {
      // What it tells a user is a text of its own, and names no other step.
      step.aside(['info']);
      return {
        value: decoded(step.text('picklistValueName') ?? ''),
        fields: step.texts('fieldNames').flatMap((name) => fieldOf(object, name) ?? []),
        line: step.line,
      };
    }),
    place: { component: key, path: path ?? '', line: part.line },
  };
}
