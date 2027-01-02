/**
 * The model of objects that names are resolved against: for each object its fields, and for each relationship
 * the field behind it and the object it leads to.
 *
 * It is built from what a snapshot holds and from two things no file says: the rule that a standard relationship
 * `Xyz` is the field `XyzId`, and a short table of relationships that every org has. It never guesses. A name
 * it does not find is `unresolved` or `external`, and a relationship whose end it does not know leads nowhere,
 * which the caller records.
 */
import { foldName, keyOrNull, type ComponentKey } from '../core/keys.ts';
import { geolocationField, isCustomName, namespaceOf, plainNamespaceOf } from './names.ts';

/** What became of a name: the component it stands for, if that has a key, and how certain that is. */
export interface Target {
  /** `null` for a name that has no key: a custom name that was not found. */
  readonly to: ComponentKey | null;
  readonly toType: string;
  /**
   * - `resolved`: a file of the snapshot defines the component.
   * - `external`: no file defines it and it has a key all the same: Salesforce provides it, or a package that
   *   is not in the snapshot, or the snapshot holds only parts of it.
   * - `unresolved`: a custom name that nothing in the snapshot defines.
   */
  readonly resolution: 'resolved' | 'unresolved' | 'external';
  /**
   * The component is `external`, and a file of the org that the repository tracks defines it (decision record 0254).
   */
  readonly byOrg?: true;
}

/** Whether a file defines the component: one of the snapshot, or one of the org that the repository tracks. */
export const isDefined = (target: Target): boolean => target.resolution === 'resolved' || target.byOrg === true;

/** What the file of a field says that a path needs. */
export interface FieldFacts {
  /** The type as the file says it, such as `Lookup`. `null` if the file names none. */
  readonly type: string | null;
  /** The objects the field points at, as the file names them. */
  readonly referenceTo: readonly string[];
  /**
   * Of a relationship of a custom metadata type to the definition of a field: the field of the same type whose
   * value says which object the field is of, as the file names it (`Billing_Rule__mdt.Object__c`).
   */
  readonly controllingField?: string;
  /**
   * Of a lookup or a master-detail field: the name of the relationship from the object it points at, as the file
   * names it: `Lines` is the child relationship `Lines__r`.
   */
  readonly relationshipName?: string;
}

/** A field whose file says that it leads to another object (`ObjectModel.lookups`). */
export interface LookupOf {
  /** The folded name of the field, without its object. */
  readonly name: string;
  readonly field: Target;
  /** The objects the file names, as written. */
  readonly leadsTo: readonly string[];
  /** True where the file says that the field is a master-detail field. */
  readonly masterDetail: boolean;
}

/** Whether an object has a field, as far as the snapshot can tell (`ObjectModel.fieldOn`). */
export type FieldOn =
  { readonly is: 'defined'; readonly target: Target } | { readonly is: 'absent' } | { readonly is: 'unknown' };

export interface ObjectModel {
  /** The object of this name. */
  object(name: string): Target;
  /** The field `name` of the object `object`. */
  field(object: string, name: string): Target;
  /**
   * Whether the object `object` has the field `name`, as far as the snapshot can tell (decision record 0167):
   * `defined`, with the field, where a file of the snapshot defines it or, in a model that knows the descriptions of
   * the org (`describedModel`), the description of the object holds it; `absent` where the field can be on the object
   * only by a file the snapshot would hold, as a custom field of no package, or the object was described without it;
   * `unknown` otherwise, as for a standard field or a field of a package that no file and no description names, also
   * one the short lists name.
   */
  fieldOn(object: string, name: string): FieldOn;
  /** Whether a file defines a field of this name on any object. */
  isFieldName(name: string): boolean;
  /**
   * A component whose name has no suffix and no parent, such as a global value set. A class named as Salesforce names
   * one it gives no name of, by the first 15 characters of its id and `NotFound`, is the class the org lists with that
   * id (`classIds`, decision record 0202).
   */
  component(type: string, name: string): Target;
  /**
   * A step through a relationship: the field behind it, and the name of the object it leads to. `leadsTo` is
   * `null` when that is not known. `Account__r` is the field `Account__c`, and `Owner` is the field `OwnerId`.
   */
  relationship(object: string, name: string): { readonly field: Target; readonly leadsTo: string | null };
  /**
   * A child relationship of the object `object`: the lookup field of the child object that defines it, and the
   * name of that object. `null` where it is not known. `Lines__r` of an invoice is the field `Invoice__c` of the
   * line where the file of that field names the relationship `Lines`.
   */
  childRelationship(object: string, name: string): { readonly field: Target; readonly object: string } | null;
  /**
   * The fields of the object `object` whose files say that they lead to another object, as a lookup or a
   * master-detail field does: each by its folded name, with the objects its file names, and whether its file says
   * that it is a master-detail field. A field of Salesforce has no file, so only of a custom object is every such
   * field among them.
   */
  lookups(object: string): readonly LookupOf[];
  /** What the file of the field `name` of the object `object` says. `undefined` where no file defines the field. */
  facts(object: string, name: string): FieldFacts | undefined;
  /**
   * Whether a name is that of an object: one the snapshot has a component for, one a file uses as the name of an
   * object, a custom one by its suffix (`Invoice__c`, `Billing_Rule__mdt`), a standard object the short lists of
   * this file name (`STANDARD_OBJECTS`), or one the org lists (decision record 0168). Apex needs it to tell an object
   * from a type of Salesforce, such as `Database.SaveResult`, without a description of the org (decision record 0084).
   */
  isObject(name: string): boolean;
  /**
   * Whether the snapshot, the short lists or the org say that an object of this name exists: one the snapshot has a
   * component for, one a file uses as the name of an object, a standard object of the short lists, or one the org
   * lists by a custom name, such as a share object (decision record 0168). A custom name alone does not say it
   * (decision record 0087), and neither does the list alone for a name without a suffix (`listedOnly`).
   */
  knowsObject(name: string): boolean;
  /**
   * Whether only the list of the org makes this name one of an object: the org lists it, it has no suffix of a custom
   * object, and neither the snapshot nor the short lists know it. Salesforce has classes of some such names, such as
   * `Site` and `Location`, so code that names it may mean the class (decision record 0168).
   */
  listedOnly(name: string): boolean;
}

/**
 * What the files of the org that a repository tracks define, for the names that no file of the repository defines
 * (decision record 0254).
 */
export interface OrgFiles {
  /** The names of the objects that the snapshot of the org has a component for, defined or not. */
  readonly objects: readonly string[];
  /** The keys of the objects and the fields that a file of the org defines. */
  readonly defined: ReadonlySet<ComponentKey>;
  /** What is known of each of these fields. */
  readonly fields: ReadonlyMap<ComponentKey, FieldFacts>;
}

export interface ModelInput {
  /** The keys of the components that a file of the snapshot defines. */
  readonly defined: ReadonlySet<ComponentKey>;
  /** The names of the objects the snapshot has a component for, defined or not. */
  readonly objects: Iterable<string>;
  /** Names that a file uses as the name of an object, such as the target of a lookup. */
  readonly namedObjects: Iterable<string>;
  /** What is known of each field that a file defines. */
  readonly fields: ReadonlyMap<ComponentKey, FieldFacts>;
  /**
   * The objects the org lists, for a snapshot of an org that holds the list (decision record 0168), and the objects of
   * the model of the standard objects the analysis is given, also of a repository (decision record 0187). Each is an
   * object the org has, whether or not the snapshot holds a file of it. A name the list lacks is not said to be none.
   */
  readonly listed?: Iterable<string> | undefined;
  /**
   * The classes the org lists, by the first 15 characters of the id it lists each with, with the name each came back
   * with, for a snapshot of an org (decision record 0202).
   */
  readonly classIds?: ReadonlyMap<string, string> | undefined;
  /**
   * The files of the org that the repository tracks, where the analysis is given them (decision record 0254). What a
   * file of the snapshot defines is never looked up in them, and they never deny a name: one they lack is as it would
   * be without them.
   */
  readonly org?: OrgFiles | undefined;
}

/**
 * The name of a class that Salesforce gives where it does not name the class, as in the name of an Apex action of a flow
 * of an org: the first 15 characters of the id of the class, then `NotFound` (decision record 0202).
 */
export const CLASS_BY_ID = /^(01p[0-9A-Za-z]{12})NotFound$/;

/** A custom field of a contact as a person account shows it: `Level__pc` of the account is `Level__c` of the contact. */
export const PERSON_ACCOUNT_FIELD = /__pc$/i;

/**
 * The relationship of a custom lookup field. `Level__pr` is the one of the field `Level__pc`, which a person account
 * shows of its contact.
 */
const CUSTOM_RELATIONSHIP = /__p?r$/i;

/** The field behind a relationship to a parent, by the rule: `Account__r` is `Account__c`, and `Owner` is `OwnerId`. */
export const lookupFieldOf = (relationship: string): string =>
  CUSTOM_RELATIONSHIP.test(relationship) ? `${relationship.slice(0, -1)}c` : `${relationship}Id`;

/**
 * The objects that show the fields of the contact of a person account, by folded name: the account, and the two
 * objects under which an org with person accounts hands out parts of the account (decision record 0075).
 */
export const PERSON_ACCOUNT_OBJECTS: ReadonlySet<string> = new Set(['account', 'personaccount', 'businessaccount']);

/** The object of the record that holds a relationship. */
const SELF = '';

/**
 * The names Salesforce reports and lists as objects that hold no metadata: `AggregateResult`, which Apex names as the
 * type of the rows of a query with an aggregate function, and `Name`, the object of the record that a relationship of
 * several objects, such as `Owner`, leads to in a query. The analysis gives nothing for them on purpose (decision record
 * 0087), the cross-check counts a pair to one apart (decision records 0110 and 0166), and the list of the objects of an
 * org does not make one an object (decision record 0172): the test org lists `AggregateResult`, as what run 58 of
 * "Live org" printed suggests.
 */
export const NO_METADATA_OBJECTS: readonly string[] = ['AggregateResult', 'Name'];
const NO_METADATA: ReadonlySet<string> = new Set(NO_METADATA_OBJECTS.map((name) => foldName(name)));

/**
 * Where the relationships lead that every org has, by their folded name. A relationship named like a standard
 * object leads to that object: `Contact.Account` is an account.
 *
 * `Owner` is taken as a user. The owner of a record of some objects can be a queue, and a formula says so with
 * `Owner:Queue`. `Parent` is taken as the object itself, or as the object that a share, a row of a history or an entry
 * of a feed is of (`ofWhichObject`), which is wrong for the few objects whose parent is of another kind (an attachment,
 * a note).
 */
const STANDARD_RELATIONSHIPS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    owner: 'User',
    createdby: 'User',
    lastmodifiedby: 'User',
    manager: 'User',
    recordtype: 'RecordType',
    parent: SELF,
    masterrecord: SELF,
    reportsto: 'Contact',
    account: 'Account',
    asset: 'Asset',
    businesshours: 'BusinessHours',
    campaign: 'Campaign',
    case: 'Case',
    contact: 'Contact',
    contract: 'Contract',
    individual: 'Individual',
    lead: 'Lead',
    opportunity: 'Opportunity',
    order: 'Order',
    pricebook2: 'Pricebook2',
    product2: 'Product2',
    profile: 'Profile',
    user: 'User',
    userrole: 'UserRole',
  }),
);

/**
 * The child relationships that every org has, which no file names: by the folded name of the parent object and of
 * the relationship, the child object and its lookup field. Only these are known, of the many Salesforce provides.
 */
const STANDARD_CHILD_RELATIONSHIPS: ReadonlyMap<string, { readonly object: string; readonly field: string }> = new Map(
  Object.entries({
    'account\nchildaccounts': { object: 'Account', field: 'ParentId' },
    'account\ncontacts': { object: 'Contact', field: 'AccountId' },
    'account\nopportunities': { object: 'Opportunity', field: 'AccountId' },
    'account\ncases': { object: 'Case', field: 'AccountId' },
    'account\nassets': { object: 'Asset', field: 'AccountId' },
    'account\ncontracts': { object: 'Contract', field: 'AccountId' },
    'account\norders': { object: 'Order', field: 'AccountId' },
    'contact\ncases': { object: 'Case', field: 'ContactId' },
    'contact\nassets': { object: 'Asset', field: 'ContactId' },
    'opportunity\nopportunitylineitems': { object: 'OpportunityLineItem', field: 'OpportunityId' },
    'opportunity\nopportunitycontactroles': { object: 'OpportunityContactRole', field: 'OpportunityId' },
    'campaign\ncampaignmembers': { object: 'CampaignMember', field: 'CampaignId' },
    'campaign\nopportunities': { object: 'Opportunity', field: 'CampaignId' },
    'order\norderitems': { object: 'OrderItem', field: 'OrderId' },
    'case\ncasecomments': { object: 'CaseComment', field: 'ParentId' },
  }),
);

/**
 * The fields of standard objects that the short list of child relationships names, by the folded names of the
 * object and the field: `Contact.AccountId`, which the child relationship `Contacts` of an account stands for.
 */
const LISTED_FIELDS: ReadonlySet<string> = new Set(
  [...STANDARD_CHILD_RELATIONSHIPS.values()].map(({ object, field }) => `${foldName(object)}\n${foldName(field)}`),
);

/** The types of a field whose value is a text, by their folded names. */
const TEXT_TYPES: ReadonlySet<string> = new Set(['text', 'textarea', 'longtextarea']);

/**
 * Whether the file of a field says that its value is a text: of the type `Text`, `TextArea` or `LongTextArea`. Only
 * such a value of a record of a custom metadata type can hold a name (decision records 0065 and 0092).
 */
export const holdsText = (facts: FieldFacts | undefined): boolean => TEXT_TYPES.has(foldName(facts?.type ?? ''));

/**
 * Whether the short lists of this file name the field `field` of the standard object `object`, which every org has.
 * Only the lookup fields behind its child relationships are named there (decision record 0087).
 */
export const isListedField = (object: string, field: string): boolean =>
  LISTED_FIELDS.has(`${foldName(object)}\n${foldName(field)}`);

/** The fields that Salesforce gives custom objects, by folded name. Any other field of one has the suffix `__c`. */
const FIELDS_OF_CUSTOM_OBJECTS: ReadonlySet<string> = new Set([
  ...['connectionreceivedid', 'connectionsentid', 'createdbyid', 'createddate', 'currencyisocode', 'division', 'id'],
  ...['isdeleted', 'islocked', 'lastactivitydate', 'lastmodifiedbyid', 'lastmodifieddate', 'lastreferenceddate'],
  ...['lastvieweddate', 'mayedit', 'name', 'ownerid', 'recordtypeid', 'setupownerid', 'systemmodstamp'],
  'userrecordaccessid',
]);

/** The fields that Salesforce gives the share object of a custom object, `Name__Share`, by folded name. */
const FIELDS_OF_SHARE_OBJECTS: ReadonlySet<string> = new Set([
  ...['accesslevel', 'id', 'isdeleted', 'lastmodifiedbyid', 'lastmodifieddate', 'parentid', 'rowcause'],
  'userorgroupid',
]);

/**
 * Whether the field is one that Salesforce gives custom objects, on a custom object, or their share objects, on one of
 * those: no file of the object names it, and the object can have it (decision record 0261).
 */
export const isGivenToCustomObjects = (object: string, field: string): boolean =>
  (/__c$/i.test(object) && FIELDS_OF_CUSTOM_OBJECTS.has(foldName(field))) ||
  (/__share$/i.test(object) && FIELDS_OF_SHARE_OBJECTS.has(foldName(field)));

/** Whether Salesforce gives a field of this name to every custom object, or to the share object of each. */
export const isGivenToSome = (field: string): boolean =>
  FIELDS_OF_CUSTOM_OBJECTS.has(foldName(field)) || FIELDS_OF_SHARE_OBJECTS.has(foldName(field));

/**
 * Whether the field is the lookup of the share object of a standard object to the record it shares, which has the name
 * of that object, as `AccountShare.AccountId`: of a custom object it is `ParentId` (decision record 0263).
 */
export const isLookupOfShare = (object: string, field: string): boolean =>
  /^[a-z][a-z0-9]*share$/i.test(object) && foldName(field) === `${foldName(object).slice(0, -'share'.length)}id`;

/** Whether no custom object can have a field of this name: one without a suffix that Salesforce gives none (0257). */
export const isOfNoCustomObject = (object: string, field: string): boolean =>
  /__c$/i.test(object) && !field.includes('__') && !FIELDS_OF_CUSTOM_OBJECTS.has(foldName(field));

/** The objects that Salesforce makes of a custom object for its shares, its history and its feed: `Name__History`. */
const MADE_OF_A_CUSTOM_OBJECT = /^(\w+)__(?:share|history|feed)$/i;
/** The object that Salesforce makes of a standard object for its feed: `AccountFeed`. */
const MADE_OF_A_STANDARD_OBJECT = /^([a-z][a-z0-9]*)feed$/i;

/**
 * The object whose records `Parent` of a share, a row of a history or an entry of a feed leads to (decision record 0266):
 * `Name__c` of `Name__History`, and `Account` of `AccountFeed`. Any other object itself, whose parent is of its kind.
 */
function ofWhichObject(object: string): string {
  const [, custom] = MADE_OF_A_CUSTOM_OBJECT.exec(object) ?? [];
  if (custom !== undefined) return `${custom}__c`;
  const [, standard] = MADE_OF_A_STANDARD_OBJECT.exec(object) ?? [];
  const isKnown = standard !== undefined && STANDARD_RELATIONSHIPS.get(foldName(standard)) !== undefined;
  return isKnown ? standard : object;
}

/** The relationships of a task and an event that lead to a record of one of several objects: `What`, `Who`. */
const POLYMORPHIC_RELATIONSHIPS: ReadonlySet<string> = new Set(['what', 'who']);

/**
 * The field behind a name that stands where a field does and that is a relationship every org has, as a report
 * type, a quick action and a classic email template name a lookup field of Salesforce: `Owner` is the field
 * `OwnerId`, and `What` of a task `WhatId`. `undefined` for any other name.
 */
export function standardLookupField(name: string): string | undefined {
  const folded = foldName(name);
  return STANDARD_RELATIONSHIPS.has(folded) || POLYMORPHIC_RELATIONSHIPS.has(folded) ? `${name}Id` : undefined;
}

/**
 * The objects behind the global variables that stand for a record: `$User.Department` is a field of the user.
 * By the folded name of the variable.
 */
export const GLOBAL_OBJECTS: ReadonlyMap<string, string> = new Map(
  Object.entries({ $user: 'User', $profile: 'Profile', $userrole: 'UserRole', $organization: 'Organization' }),
);

/**
 * The standard objects that the short lists above name, by folded name: those their relationships lead to, those
 * their child relationships are of and lead to, the task and the event, which show the custom fields of activities,
 * and those behind global variables. No other object of Salesforce is known here (decision record 0080).
 */
const STANDARD_OBJECTS: ReadonlySet<string> = new Set(
  [
    ...STANDARD_RELATIONSHIPS.values(),
    ...[...STANDARD_CHILD_RELATIONSHIPS].flatMap(([id, { object }]) => [id.slice(0, id.indexOf('\n')), object]),
    'Task',
    'Event',
    ...GLOBAL_OBJECTS.values(),
  ]
    .filter((name) => name !== SELF)
    .map(foldName),
);

/** The suffix of a custom object and of an external object, which a tab of the object has in its name. */
const OBJECT_SUFFIX = /__[cx]$/i;

/**
 * The prefix of the package of a component a name of the snapshot does not define, or `null` where it is of none. A
 * name with a parent, such as the alert `Invoice__c.Overdue`, says with its own part whether it is of a package: the
 * suffix of the object is no prefix, and neither is that of a sharing reason. The record of a custom metadata type is
 * named with its type, which is written without a suffix, and is of a package when its type is. A tab of an object has the name of the object, with its
 * suffix, and a page layout the name of its object before a hyphen: it is of a package where its object is, or where
 * its own name has a prefix (decision record 0125).
 */
function packageOf(type: string, name: string): string | null {
  if (type === 'CustomMetadata') return plainNamespaceOf(name);
  // A sharing reason has the suffix of a custom field in its own name, `Invoice__c.ns__Keeper__c` (decision record
  // 0183).
  if (type === 'SharingReason') return namespaceOf(name.slice(name.lastIndexOf('.') + 1));
  if (type === 'Layout') {
    const hyphen = name.indexOf('-');
    if (hyphen > 0) return namespaceOf(name.slice(0, hyphen)) ?? plainNamespaceOf(name.slice(hyphen + 1));
  }
  const own = name.slice(name.lastIndexOf('.') + 1);
  return type === 'CustomTab' && OBJECT_SUFFIX.test(own) ? namespaceOf(own) : plainNamespaceOf(own);
}

const NO_ORG: OrgFiles = { objects: [], defined: new Set(), fields: new Map() };

export function buildModel(input: ModelInput): ObjectModel {
  const { defined, fields, org = NO_ORG } = input;
  /** The objects with a component, and the names used for objects, by folded name with the spelling of the source. */
  const objects = new Map<string, string>();
  for (const name of input.objects) objects.set(foldName(name), name);
  const named = new Map<string, string>(objects);
  for (const name of input.namedObjects) if (!named.has(foldName(name))) named.set(foldName(name), name);
  /** The objects the snapshot of the tracked org has a component for, by folded name with the spelling of the org. */
  const ofOrg = new Map(org.objects.map((name) => [foldName(name), name] as const));
  // An object of the org that the repository tracks is one that exists, as one a file of the repository names.
  for (const [folded, name] of ofOrg) if (!named.has(folded)) named.set(folded, name);
  for (const facts of org.fields.values()) {
    for (const name of facts.referenceTo) if (!named.has(foldName(name))) named.set(foldName(name), name);
  }
  /**
   * The objects the org lists, by folded name, but for those that hold no metadata (decision record 0172). They name
   * no relationship, as the names of the files do.
   */
  const listed = new Set<string>();
  for (const name of input.listed ?? []) if (!NO_METADATA.has(foldName(name))) listed.add(foldName(name));

  const resolved = (to: ComponentKey, toType: string): Target => ({ to, toType, resolution: 'resolved' });
  const external = (to: ComponentKey, toType: string): Target => ({ to, toType, resolution: 'external' });
  const byOrg = (to: ComponentKey, toType: string): Target => ({ to, toType, resolution: 'external', byOrg: true });
  const unresolved = (toType: string): Target => ({ to: null, toType, resolution: 'unresolved' });

  const object = (name: string): Target => {
    const key = keyOrNull('CustomObject', name);
    if (key === null) return unresolved('CustomObject');
    if (defined.has(key)) return resolved(key, 'CustomObject');
    if (org.defined.has(key)) return byOrg(key, 'CustomObject');
    // The snapshot holds parts of the object and not its file, Salesforce provides it, a package does, or the org
    // lists it, as a share object of a custom object (decision record 0168).
    const folded = foldName(name);
    const known = objects.has(folded) || ofOrg.has(folded) || listed.has(folded);
    if (known || !isCustomName(name) || namespaceOf(name) !== null) return external(key, 'CustomObject');
    return unresolved('CustomObject');
  };

  const field = (written: string, writtenName: string): Target => {
    // Some objects show custom fields that belong to another: a task and an event those of `Activity`, and an
    // account, as `PersonAccount` and `BusinessAccount`, those of the contact of a person account, spelled `__pc`.
    const folded = foldName(written);
    const custom = isCustomName(writtenName);
    const ofActivity = custom && (folded === 'task' || folded === 'event');
    const ofContact = custom && PERSON_ACCOUNT_OBJECTS.has(folded) && PERSON_ACCOUNT_FIELD.test(writtenName);
    const objectName = ofActivity ? 'Activity' : ofContact ? 'Contact' : written;
    const name = ofContact ? `${writtenName.slice(0, -2)}c` : writtenName;
    const key = keyOrNull('CustomField', `${objectName}.${name}`);
    if (key === null) return unresolved('CustomField');
    // Where the snapshot holds no such field of the contact, it can hold the field as the account shows it, in a file
    // of its own, as the file of the object `PersonAccount` can.
    const shown = ofContact ? keyOrNull('CustomField', `${written}.${writtenName}`) : null;
    const whole = geolocationField(name);
    const wholeKey = whole === null ? null : keyOrNull('CustomField', `${objectName}.${whole}`);
    const keys = [key, shown, wholeKey].filter((one) => one !== null);
    const own = keys.find((one) => defined.has(one));
    if (own !== undefined) return resolved(own, 'CustomField');
    // The files of the repository come first, whichever of the names they define (decision record 0254).
    const known = keys.find((one) => org.defined.has(one));
    if (known !== undefined) return byOrg(known, 'CustomField');

    const ofObject = foldName(objectName);
    if (!objects.has(ofObject) && isCustomName(objectName)) {
      // The object is not in the snapshot. A package explains that, whether or not the org lists the object. An
      // object of the org's own that it lists, such as a share object, is as one the snapshot holds (decision record
      // 0168), and nothing else explains one it does not list.
      if (namespaceOf(objectName) !== null) return external(key, 'CustomField');
      if (!listed.has(ofObject) && !ofOrg.has(ofObject)) return unresolved('CustomField');
    }
    if (isCustomName(name) && namespaceOf(name) === null) return unresolved('CustomField');
    return external(key, 'CustomField');
  };

  const component = (type: string, name: string): Target => {
    const key = keyOrNull(type, name);
    if (key === null) return unresolved(type);
    if (defined.has(key)) return resolved(key, type);
    const id = type === 'ApexClass' ? CLASS_BY_ID.exec(name)?.[1] : undefined;
    const named = id === undefined ? undefined : input.classIds?.get(id);
    if (named !== undefined) return component(type, named);
    return packageOf(type, name) === null ? unresolved(type) : external(key, type);
  };

  /** What the file that defines a field says of it: a file of the snapshot, or one of the tracked org. */
  const factsFor = (target: Target): FieldFacts | undefined => {
    if (target.to === null) return undefined;
    return target.resolution === 'resolved'
      ? fields.get(target.to)
      : target.byOrg === true
        ? org.fields.get(target.to)
        : undefined;
  };

  const relationship = (objectName: string, name: string): { field: Target; leadsTo: string | null } => {
    const custom = CUSTOM_RELATIONSHIP.test(name);
    const behind = field(objectName, lookupFieldOf(name));
    const facts = factsFor(behind);
    const [only, ...others] = facts?.referenceTo ?? [];
    if (only !== undefined && others.length === 0) return { field: behind, leadsTo: only };
    // A hierarchy field names no object: it points at the object it is a field of.
    if (facts?.type === 'Hierarchy') return { field: behind, leadsTo: objectName };
    if (custom) return { field: behind, leadsTo: null };
    const folded = foldName(name);
    const known = named.get(folded) ?? STANDARD_RELATIONSHIPS.get(folded);
    return {
      field: behind,
      leadsTo:
        known === undefined
          ? null
          : known === SELF
            ? folded === 'parent'
              ? ofWhichObject(objectName)
              : objectName
            : known,
    };
  };

  const factsOf = (objectName: string, name: string): FieldFacts | undefined => factsFor(field(objectName, name));

  const definesLookup = (objectName: string, relationship: string): boolean =>
    field(objectName, lookupFieldOf(relationship)).resolution === 'resolved';

  let fieldNames: ReadonlySet<string> | undefined;
  const isFieldName = (name: string): boolean => {
    fieldNames ??= new Set([...fields.keys(), ...org.fields.keys()].map((key) => key.slice(key.lastIndexOf('.') + 1)));
    return fieldNames.has(foldName(name));
  };

  /** The fields that a file of the tracked org defines and no file of the snapshot. */
  const orgFields = (): [ComponentKey, FieldFacts][] => [...org.fields].filter(([key]) => !defined.has(key));

  const childrenIn = (
    of: Iterable<readonly [ComponentKey, FieldFacts]>,
    target: typeof resolved,
  ): Map<string, { field: Target; object: string } | null> => {
    const found = new Map<string, { field: Target; object: string } | null>();
    for (const [key, facts] of of) {
      if (facts.relationshipName === undefined) continue;
      const fieldName = key.slice(key.indexOf(':') + 1);
      const dot = fieldName.indexOf('.');
      const child = objects.get(fieldName.slice(0, dot)) ?? ofOrg.get(fieldName.slice(0, dot));
      if (child === undefined) continue;
      const own = fieldName.slice(dot + 1);
      const prefix = namespaceOf(own);
      const relationship = foldName(`${prefix === null ? '' : `${prefix}__`}${facts.relationshipName}__r`);
      // A hierarchy field names no object: it points at the object it is a field of.
      const parents = facts.type === 'Hierarchy' ? [child] : facts.referenceTo;
      for (const parent of new Set(parents.map(foldName))) {
        const id = `${parent}\n${relationship}`;
        found.set(id, found.has(id) ? null : { field: target(key, 'CustomField'), object: child });
      }
    }
    return found;
  };

  /**
   * The child relationships the files of the snapshot define, by the folded name of the parent object and of the
   * relationship. A custom field names its relationship without `__r`, and with the prefix of its package where
   * it has one. `null` for a relationship that two fields define. Made when it is first needed.
   */
  let children: Map<string, { field: Target; object: string } | null> | undefined;
  const childrenOf = (): Map<string, { field: Target; object: string } | null> => {
    if (children !== undefined) return children;
    children = childrenIn(fields, resolved);
    // A relationship that a field of the snapshot defines is that of the field, whatever the tracked org says of it, as
    // where the repository gives the lookup field another name (decision record 0254).
    for (const [id, child] of childrenIn(orgFields(), byOrg)) {
      const [parent = '', relationship = ''] = id.split('\n');
      if (!children.has(id) && !definesLookup(parent, relationship)) children.set(id, child);
    }
    return children;
  };

  const childRelationship = (objectName: string, name: string): { field: Target; object: string } | null => {
    const id = `${foldName(objectName)}\n${foldName(name)}`;
    const defined = childrenOf().get(id);
    if (defined !== undefined) return defined;
    const known = STANDARD_CHILD_RELATIONSHIPS.get(id);
    return known === undefined ? null : { field: field(known.object, known.field), object: known.object };
  };

  /** The fields that lead to an object, by the folded name of their own object. Made when it is first needed. */
  let lookupsByObject: Map<string, LookupOf[]> | undefined;
  const lookups = (objectName: string): readonly LookupOf[] => {
    if (lookupsByObject === undefined) {
      const made = new Map<string, LookupOf[]>();
      const take = (key: ComponentKey, facts: FieldFacts, target: typeof resolved): void => {
        if (facts.referenceTo.length === 0) return;
        const fieldName = key.slice(key.indexOf(':') + 1);
        const dot = fieldName.indexOf('.');
        const object = fieldName.slice(0, dot);
        const lookup: LookupOf = {
          name: fieldName.slice(dot + 1),
          field: target(key, 'CustomField'),
          leadsTo: facts.referenceTo,
          masterDetail: foldName(facts.type ?? '') === 'masterdetail',
        };
        const others = made.get(object);
        if (others === undefined) made.set(object, [lookup]);
        else others.push(lookup);
      };
      for (const [key, facts] of fields) take(key, facts, resolved);
      for (const [key, facts] of orgFields()) take(key, facts, byOrg);
      for (const of of made.values())
        of.sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0));
      lookupsByObject = made;
    }
    return lookupsByObject.get(foldName(objectName)) ?? [];
  };

  const isObject = (name: string): boolean => {
    const folded = foldName(name);
    return named.has(folded) || isCustomName(name) || STANDARD_OBJECTS.has(folded) || listed.has(folded);
  };
  const listedOnly = (name: string): boolean => {
    const folded = foldName(name);
    return listed.has(folded) && !isCustomName(name) && !named.has(folded) && !STANDARD_OBJECTS.has(folded);
  };
  const knowsObject = (name: string): boolean => {
    const folded = foldName(name);
    return named.has(folded) || STANDARD_OBJECTS.has(folded) || (listed.has(folded) && isCustomName(name));
  };

  const fieldOn = (objectName: string, name: string): FieldOn => {
    const target = field(objectName, name);
    if (isDefined(target)) return { is: 'defined', target };
    return target.resolution === 'unresolved' ? { is: 'absent' } : { is: 'unknown' };
  };

  return {
    object,
    field,
    fieldOn,
    isFieldName,
    component,
    relationship,
    childRelationship,
    lookups,
    facts: factsOf,
    isObject,
    knowsObject,
    listedOnly,
  };
}

/** What the source says about one name of a path beyond the name. */
export interface PathHint {
  /** Of a relationship: the object it leads to, as `Owner:User` says in a formula. It is believed before the model. */
  readonly leadsTo?: string;
  /** Of the field at the end: the name it is looked for under, where the source has another name for it. */
  readonly resolveAs?: string;
  /**
   * Of a relationship: the name it is walked under, where the source names it by its field, as a report type does:
   * `Contact__c.Email` goes through the relationship `Contact__r`.
   */
  readonly asRelationship?: string;
}

/** What walking a path of names gave. */
interface Walk {
  /** The target of each name that was reached, in the order of the path. */
  readonly steps: readonly Target[];
  /** For each of them, the name of the object it was looked for on. */
  readonly on: readonly string[];
  /** True if the last name was reached. False: it is not known where the last step that was reached leads. */
  readonly complete: boolean;
}

/**
 * Walks a path of names from an object: every name but the last is a relationship, and the last is a field.
 * `['Account__r', 'Owner', 'Email']` from an invoice gives the lookup field of the invoice, the owner field of
 * the account and the email field of the user.
 *
 * The walk stops after a relationship whose end is not known. The names after it have no step. `said` holds, for
 * the name at the same index, what the source says beyond the name.
 */
export function walkPath(
  model: ObjectModel,
  start: string,
  names: readonly string[],
  said: readonly (PathHint | undefined)[] = [],
): Walk {
  const steps: Target[] = [];
  const on: string[] = [];
  let current = start;
  for (const [index, name] of names.entries()) {
    on.push(current);
    const hint = said[index];
    if (index === names.length - 1) {
      steps.push(model.field(current, hint?.resolveAs ?? name));
      break;
    }
    const { field, leadsTo } = model.relationship(current, hint?.asRelationship ?? name);
    steps.push(field);
    const next = hint?.leadsTo ?? leadsTo;
    if (next === null) return { steps, on, complete: false };
    current = next;
  }
  return { steps, on, complete: true };
}
