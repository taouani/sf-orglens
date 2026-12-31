/**
 * A reference as a file writes it, before its names are resolved, and the step that resolves it.
 *
 * Reading and resolving are two steps. Reading takes the names with their places out of one file and needs
 * nothing else, so the file can be let go. Resolving needs the model of all objects, which exists only once
 * every file was read. Every reader of this layer hands its names over in this form: the reader of objects,
 * fields, rules, record types and field sets (`objects.ts`), the reader of flows (`flows.ts`), the reader of
 * workflow rules (`workflows.ts`), the reader of records of custom metadata types (`custom-metadata.ts`), the
 * readers of email templates, report types and quick actions (`email-templates.ts`, `report-types.ts` and
 * `quick-actions.ts`) and the readers of formulas and of merge fields (`names-in-text.ts`).
 */
import { foldName, type ComponentKey } from '../core/keys.ts';
import { validateReference, type Reference, type ReferenceOrigin } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import { namesTakenFor } from './formula-names.ts';
import type { InvocableAction, InvocableActions, InvocableVariable } from './invocable.ts';
import {
  CLASS_BY_ID,
  holdsText,
  isDefined,
  lookupFieldOf,
  PERSON_ACCOUNT_FIELD,
  walkPath,
  type FieldFacts,
  type LookupOf,
  type ObjectModel,
  type PathHint,
  type Target,
} from './model.ts';
import { geolocationField, isCustomName, namespaceOf } from './names.ts';
import { join, tableOf, type Table } from './report-joins.ts';
import type { NameAt } from './values.ts';

/**
 * How the source names the target of a reference. It is kept on the reference, so that an answer can say why
 * one component refers to another.
 */
export type Via =
  | 'lookup'
  | 'filter'
  | 'summary'
  | 'controlling-field'
  | 'value-set'
  | 'display-field'
  | 'formula'
  | 'merge-field'
  /**
   * In a flow: the object of a record element, of a start or of a choice set, and the object an element gives the
   * records of to a generic Apex action or component (`dataTypeMappings`).
   */
  | 'object'
  /** In a flow: the resource a record element writes or deletes. The reference is to the object it is of. */
  | 'record'
  /**
   * In a flow: a name of a resource with a path, written without braces. Of a field update: the relationship
   * field it goes through to the parent it writes on.
   */
  | 'path'
  /**
   * In a flow: the field a record element sets by its name. The field a field update writes. The field a quick
   * action sets, and the record type it gives the records it creates.
   */
  | 'assignment'
  /** In a flow: a field a query asks for or stores. */
  | 'output'
  /** A field that records are sorted by: of a query of a flow, and of a related list of a page layout. */
  | 'sort'
  /** The date field a scheduled path, a time trigger or the due date of a task counts from. */
  | 'time'
  /**
   * What a flow starts: an Apex class, a subflow, an alert. What a workflow rule starts: an action of its object.
   * What a quick action opens: a flow, a component, a page, a canvas app. A quick action a page layout shows among
   * its actions, or a component of a console runs (decision record 0228).
   */
  | 'action'
  /** The email template of an alert and of a quick action that sends email, and the letterhead of a template. */
  | 'template'
  /** A document an email template attaches. */
  | 'attachment'
  /**
   * A field in a list: of the recipients of an alert, of the fields an outbound message sends, of the picklists
   * of a record type, of a field set, or of the fields a record of a custom metadata type gives a value. A field a
   * page layout shows, and a column of a related list of it (decision record 0228).
   */
  | 'listed-field'
  /**
   * A name that stands in a text and is compared with the name of a component: in a flow, and in a value of a
   * record of a custom metadata type that is a text.
   */
  | 'text'
  /** In a flow: the picklist field a set of choices takes its values from. */
  | 'picklist'
  /** The business process of a record type. */
  | 'business-process'
  /** The type a record of a custom metadata type is of. */
  | 'record-of'
  /**
   * A value of a record of a custom metadata type in a field that is a relationship: to the definition of an
   * object, of a field, or to another custom metadata type.
   */
  | 'value'
  /**
   * The page or component that overrides an action of an object, such as the Lightning page of its records, and that a
   * profile sets for an action of its users.
   */
  | 'action-override'
  /** A child relationship a report type joins: the reference is to the lookup field that defines it. */
  | 'join'
  /** In a flow: the flow it overrides (`overriddenFlow`), which is a flow of a managed package. */
  | 'override'
  /**
   * What the JavaScript of a Lightning component imports: an Apex method, an object, a field, a label, a component, a
   * static resource, a message channel, an asset file.
   */
  | 'import'
  /** A component that the markup of another holds, by its tag. */
  | 'tag'
  /** A component that a selector of a style sheet of another names, by the name of its element. */
  | 'selector'
  /** An object or a field that an attribute of a base component in markup names. */
  | 'attribute'
  /**
   * The named credential that the address of a request of Apex names after `callout:`, and what a named credential
   * signs in or connects with: an external credential, an authentication provider, a certificate, a connection.
   */
  | 'credential'
  /**
   * In a flow: a parameter of an Apex action, by its name. It is an invocable variable of the class of the requests
   * or of the results of the action (decision record 0102).
   */
  | 'parameter'
  /**
   * An entry of a profile, a permission set or a muting permission set that gives access to a component, or that a
   * muting permission set takes away (decision record 0125).
   */
  | 'permission'
  /** A permission set or a muting permission set that a permission set group holds. */
  | 'group'
  /** The page layout a profile assigns to the records of an object, or of a record type of it. */
  | 'layout'
  /** The flow or the Visualforce page that a login flow of a profile runs when its users log in. */
  | 'login-flow'
  /** A tab an application shows, opens first, or opens the records of an object in, in a console. */
  | 'tab'
  /** The Lightning page that is the utility bar of an application. */
  | 'utility-bar'
  /** The asset file an application shows as its logo, or the document the older kind of application shows. */
  | 'logo'
  /** The field by which a console of an application opens a record of a tab under the record the field leads to. */
  | 'console-field'
  /** The static resource a quick action shows as its icon. */
  | 'icon'
  /**
   * The asset file that the body of an email template names: by an address, or by the name a retrieve writes in the
   * place of one (decision record 0229).
   */
  | 'address'
  /** A custom button or link that a page layout shows: of its own object, or of the object of a related list. */
  | 'button'
  /** The lookup or master-detail field whose related list a page layout shows. */
  | 'related-list'
  /**
   * A lookup or master-detail field whose record a page layout shows something of: in the mini view or in a component
   * of a console, or in a column of a related list that shows a field of another object than the one it lists.
   */
  | 'related-record'
  /**
   * A Visualforce page, an s-control or a canvas app that a page layout holds: in a section, beside its feed or in a
   * console.
   */
  | 'layout-item'
  /**
   * The Apex class that gives the values a property of a Lightning web component can take, as the file of metadata of
   * the component names it (decision record 0183), or an attribute of the design of an Aura component (decision record
   * 0195).
   */
  | 'datasource'
  /**
   * An object on whose pages or actions a Lightning web component can stand, as a target of its file of metadata
   * names it (decision record 0191), or an Aura component, as its design names it (decision record 0195).
   */
  | 'target'
  /**
   * A label that a comment of the JavaScript of an Aura component names, which the code may use by a name it builds,
   * or not at all (decision record 0195).
   */
  | 'comment'
  /**
   * The bundle of the tokens of a namespace, `defaultTokens`, that a style sheet of an Aura component of it takes a
   * token from (decision record 0199).
   */
  | 'style';

/** What a record element of a flow does to the records of an object. `upsert` creates or updates them. */
export type RecordOp = 'lookup' | 'create' | 'update' | 'upsert' | 'delete';

/** What every reference says before its names are resolved. */
interface Raw {
  readonly via: Via;
  /**
   * Set for a name that was found among the tokens of a formula that could not be read as a whole, and for a
   * name in an element of a flow of a kind the reader does not know. `possible` only where the resolution says it.
   */
  readonly tier?: 'probable' | 'possible';
  /** For a reference to an object from a record element of a flow: what the element does to its records. */
  readonly op?: RecordOp;
  /** For a reference to a picklist field from a record type: the values it allows, as the file writes them. */
  readonly values?: readonly string[];
  /**
   * For a grant: what it gives, in the order of `ACCESS` of `permissions.ts`. Left out where it gives the one access
   * there is, as to a class or a page.
   */
  readonly access?: readonly string[];
  /** For a grant of a muting permission set: it takes away what it names, from the permission sets of its group. */
  readonly muted?: true;
  /**
   * For a reference of an override of an action that an application assigns for one profile: the profile, by its
   * whole name. It is no reference of its own, so that a walk does not go through a profile (decision record 0160).
   */
  readonly profile?: string;
}

/** A reference as a file writes it, before its names are resolved. */
export type RawReference = Raw &
  /** The name of an object. `kind` is `references` where nothing else is said. */
  (
    | { readonly form: 'object'; readonly at: NameAt; readonly kind?: 'references' | 'triggers-on' | 'grants' }
    | /** The name of a field of the object the component belongs to. */ { readonly form: 'field'; readonly at: NameAt }
      /**
       * The name of a component of another type. `fullName` is the name it is looked for under, where that is
       * more than the name at the place: the record of a custom metadata type is named with its type. `kind` is
       * `references` where nothing else is said. `orType` is a second type, where the file does not say which of
       * the two the component is of: it is of `orType` where a file of the snapshot defines it so, and none
       * defines it as `type`. `invocable`: the class of an Apex action of a flow, which also calls the invocable
       * method of the class where the snapshot holds it (decision record 0102). `whereDefined`: the name is a
       * reference only where a file of the snapshot defines the component, as an action of the feed that a page
       * layout names, which is one of Salesforce where no file defines it (decision record 0228).
       */
    | {
        readonly form: 'component';
        readonly type: string;
        readonly orType?: string;
        readonly at: NameAt;
        readonly fullName?: string;
        readonly kind?: 'references' | 'calls' | 'grants';
        readonly invocable?: true;
        readonly whereDefined?: true;
      }
    /**
     * A parameter of the Apex action of the class `action`, by its name at `at`: an invocable variable of the class
     * of its requests (`input`), which the flow writes, or of its results (`output`), which it reads.
     */
    | {
        readonly form: 'action-variable';
        readonly action: string;
        readonly side: 'input' | 'output';
        readonly at: NameAt;
      }
    /**
     * A name after the name of an Apex action of the class `action`, which the flow stores the results of under
     * its own name: `variable` is a result, an invocable variable of the class of the results, and `names` a path
     * from the record it holds, as in `path`. `objects` holds the object a generic type of the action stands for,
     * by the folded name of the variable (`dataTypeMappings`). Where the variable or its object is not known, the
     * names after it are not followed. In a record element that names the record a result holds: `record` for that
     * record, whose names are relationships and whose reference goes to the object at their end, as in `record`, and
     * `silent` for a field of the element, whose first `silent` names are those relationships, which the reference
     * of the record reads, as the result itself (decision record 0102).
     */
    | {
        readonly form: 'action-output';
        readonly action: string;
        readonly objects: ReadonlyMap<string, string>;
        readonly after: NameAt;
        readonly variable: NameAt;
        readonly names: readonly (NameAt & PathHint)[];
        readonly kind: 'reads' | 'writes' | 'references';
        readonly and?: 'writes';
        readonly value?: string;
        readonly record?: true;
        readonly silent?: number;
      }
    /**
     * A path of names from an object: relationships, and a field at the end. Every relationship is a read of
     * the field behind it, and `kind` is what the path says about the field at its end. `and` is a second thing
     * it says about that field: an assignment that adds to a field reads it and writes it. `value` is the value
     * of a picklist that a formula compares that field with. The first `silent` names are walked and give no
     * reference: another reference of the same element holds them. Where the walk stops within them, a warning
     * says so all the same, with the names after the stop. `ifObject` is the first name of a merge field whose
     * `start` is an object only where the model knows one of that name, as in a Lightning email template: where it
     * knows none, the path is not read, and a warning says so (decision record 0229).
     */
    | {
        readonly form: 'path';
        readonly start: string;
        readonly names: readonly (NameAt & PathHint)[];
        readonly kind: 'reads' | 'writes' | 'references' | 'grants';
        readonly ifObject?: NameAt;
        /**
         * What the path says about the field behind each relationship before the end: a read where nothing else is
         * said. An import of a field across relationships refers to each of them, as to the field at the end.
         */
        readonly through?: 'references';
        /**
         * The index of a name that the source only says to lead to an object. What stands after it is `probable` where
         * the path is not less certain already.
         */
        readonly probableAfter?: number;
        readonly and?: 'writes';
        readonly value?: string;
        readonly silent?: number;
      }
    /**
     * A field of the parent of a record, as a field update that writes on the parent names it: the relationship
     * field of the object `start` by its own name, such as `Invoice__c` and not `Invoice__r`, and the field of
     * the object that relationship leads to. The relationship field is a read, with the via of a path, and the
     * field at the end is written.
     */
    | { readonly form: 'parent-field'; readonly start: string; readonly through: NameAt; readonly at: NameAt }
    /**
     * A record that is written or deleted as a whole: a path of relationships from an object, which can be
     * empty. Every relationship is a read of the field behind it, and the reference goes to the object at the
     * end, at the place `at`.
     */
    | { readonly form: 'record'; readonly start: string; readonly names: readonly NameAt[]; readonly at: NameAt }
    /**
     * A text that is compared with the name of a record type of the object at the end of a path of
     * relationships. It is a reference only if the snapshot holds a record type of that name on that object. A
     * relationship can say the object it leads to (`leadsTo`), as `What:Account` does.
     */
    | {
        readonly form: 'record-type';
        readonly start: string;
        readonly names: readonly (NameAt & PathHint)[];
        readonly at: NameAt;
      }
    /**
     * Names that could not be followed, because nothing says which object the name before them holds. `after`
     * is that name, or `null` where the element names nothing that could say it. `oneOf` holds the objects that
     * record can be of, where that is known: a field alone after it is then read on each of them that defines it, at
     * `possible`, and is not followed only where none does, as the recipient of a Lightning email template (decision
     * record 0167). One object alone, as the name of a related list of Salesforce holds it, is `probable` (decision
     * record 0256).
     */
    | {
        readonly form: 'unfollowed';
        readonly after: NameAt | null;
        readonly names: readonly NameAt[];
        readonly oneOf?: readonly string[];
        /** Where `oneOf` is set: the value of a picklist that a formula compares the field with. */
        readonly value?: string;
      }
    /**
     * What a report type joins, at `at`, to the table reached from its object `start` through its earlier joins
     * `joins`: a child relationship, or one of the other forms `report-joins.ts` knows. The reference is to the lookup
     * field of the child object, or to that object where the field is not known.
     */
    | { readonly form: 'join'; readonly start: string; readonly joins: readonly string[]; readonly at: NameAt }
    /**
     * A name of a Visualforce template at `at` that is a child relationship of the object `start`, or a relationship
     * to a parent: then `names` are the names of the path from `start` that it is. The path is followed where the name
     * is no child relationship that is known and is a lookup field the snapshot holds or knows to be outside it.
     */
    | {
        readonly form: 'child-or-path';
        readonly start: string;
        readonly at: NameAt;
        readonly names: readonly (NameAt & PathHint)[];
      }
    /**
     * A field that a report type lists: a path of names from the table reached from the object `start` through the
     * joins `joins`. Every name before the last is a lookup field, and is read. The field at the end is referred to.
     */
    | {
        readonly form: 'column';
        readonly start: string;
        readonly joins: readonly string[];
        readonly names: readonly (NameAt & PathHint)[];
      }
    /**
     * The field of the object `child` that leads to the object named at `at`, which the file does not name: a
     * column of a related list of `child` that shows a field of another object shows it through that field
     * (decision record 0228). `own` is the field the list itself is made of, which has a reference of its own. Where
     * the file of one other field of `child` says that it is a master-detail field and leads to the object, the
     * reference is to that field, at `probable`, and to any other field whose file says that it leads there, at
     * `possible`. Where the files name every such field of `child` and none of them is a master-detail field that
     * leads there, a warning names the other fields of `child` that lead to an object.
     */
    | { readonly form: 'lookup-to'; readonly child: string; readonly own: NameAt; readonly at: NameAt }
    /**
     * A value of a record of a custom metadata type that is one name, or two joined by a dot, given the field
     * `field` of the type `start`. What it names depends on that field, which only the model knows. `record`
     * holds every value of the same record by the folded name of its field: the object of a field is the value
     * of another field, and a text can name a field of an object that the record names. `typed` says that the file
     * of the record gives the value the type `xsd:string`, and not no type at all (decision record 0224).
     */
    | {
        readonly form: 'record-value';
        readonly start: string;
        readonly field: string;
        readonly names: readonly NameAt[];
        readonly record: ReadonlyMap<string, string>;
        readonly typed: boolean;
      }
  );

/** Something in a file that a reader does not read as a name. */
export interface Unread {
  /** The element that holds it. */
  readonly element: string;
  /** What stands there, cut after `LONGEST_TEXT_SHOWN` characters. */
  readonly text: string;
  readonly line: number;
  readonly column: number;
  /**
   * Why it is not read, where the reader knows more than that it is no name: `start` for a name whose first
   * part is nothing the text around it knows, such as a resource that a flow does not hold, `action-type` for an
   * action of a workflow rule of a type that is not known here (the element `type`) or of no type (the element
   * `name`), `override-type` for an override of an action of an object of a type that is not known here (the
   * element `type`) or of no type (the element `content`), `console-tab` for a field of a mapping of a console whose
   * tab is no tab of an object, `console` for the settings of a console of the older kind of application, `tag` for
   * a tag of the markup of a Visualforce email template of a namespace not known here or of a name of a form not known
   * here, `markup` for the place where the reader of markup cannot read such a markup on (decision record 0163), and
   * `namespace` for a component of a local action of a flow of a namespace that is not known here, or of none
   * (decision record 0164). Of a page layout (decision record 0228): `list-button` for a button of a related list whose
   * object its name does not say, `layout-button` for a button of a layout whose name says no object,
   * `layout-action` for an action of a type that is not known here (the element `actionType`) or of none (the element
   * `actionName`), and `layout-item` for something a layout shows that is not read, the report of a chart, an asset
   * of Analytics or a filter of the feed. `address` for the address of an asset file in the body of an email template
   * in a form that is not known here (decision record 0229).
   */
  readonly why?:
    | 'start'
    | 'action-type'
    | 'override-type'
    | 'console-tab'
    | 'console'
    | 'tag'
    | 'markup'
    | 'namespace'
    | 'list-button'
    | 'layout-button'
    | 'layout-action'
    | 'layout-item'
    | 'address';
}

/** At most this many characters of a text that is not a name, or of one name, are shown in an issue. */
export const LONGEST_TEXT_SHOWN = 60;
/** The name of an object or of a field, as a value of a record of a custom metadata type holds it. */
const ONE_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * What a field of a custom metadata type is a relationship to, by its folded name: `entitydefinition`,
 * `fielddefinition` or another custom metadata type. `null` for a field that is no relationship. The type of the
 * field is compared in any case, as the types of a text are.
 */
const relationshipTo = (facts: FieldFacts | undefined): string | null => {
  const [only, ...others] = facts?.referenceTo ?? [];
  const relationship = foldName(facts?.type ?? '') === 'metadatarelationship';
  return relationship && only !== undefined && others.length === 0 ? foldName(only) : null;
};
/** At most this many characters of a path that was not followed are shown, and this many of its names are kept. */
const LONGEST_PATH_SHOWN = 200;
export const MOST_NAMES_SHOWN = 20;
/**
 * What a path that was not followed ends at, as `details.endsAt` of its warning says: a field, or the object of the
 * record an element of a flow writes or deletes as a whole (decision record 0074), or the named credential of the
 * address of a request of Apex (decision record 0097).
 */
export type EndsAt = 'field' | 'object' | 'credential';

/**
 * The folded names of the fields that a name of a path that was not followed can turn out to be, on whatever
 * object, as the model resolves a name (`model.ts`): the field at the end of a path, or the field behind a
 * relationship. `Invoice__r` is the field `Invoice__c` and `Account` is `AccountId`. `Level__pr` is the field
 * `Level__pc`, which of an account is `Level__c` of the contact. `Place__Latitude__s` is a part of `Place__c`, and
 * `QueueName` after `Owner:Queue` is the name of a group. A name too many does no harm: it only makes a warning
 * count for more answers (decision record 0074).
 */
export function fieldsANameCanBe(name: string): string[] {
  const folded = foldName(name);
  const names = [folded, `${folded}id`, ...namesTakenFor(name).map(foldName)];
  const whole = geolocationField(name);
  if (whole !== null) names.push(foldName(whole));
  if (/__p?r$/.test(folded)) names.push(`${folded.slice(0, -1)}c`);
  if (/__p[rc]$/.test(folded)) names.push(`${folded.slice(0, -2)}c`);
  return [...new Set(names)];
}

/**
 * The relationship of a lookup field, by the name of the field, in any case: `Invoice__c` is `Invoice__r`, and
 * `AccountId` is `Account`. Any other name is taken for the name of a relationship.
 */
export const relationshipOf = (field: string): string =>
  /__p?c$/i.test(field) ? `${field.slice(0, -1)}r` : /[A-Za-z0-9]id$/i.test(field) ? field.slice(0, -2) : field;

/**
 * Whether the names that were not followed are the field `Id` alone. It gives no reference where its object is
 * known, so nothing is missed where it is not, and no warning says it (decision record 0082).
 */
const onlyId = (names: readonly NameAt[]): boolean => names.length === 1 && foldName(names[0]?.name ?? '') === 'id';

/** Takes out of the list what stands in it a second time from the place `from` on, by what `said` gives of each. */
function once<T>(list: T[], from: number, said: (one: T) => readonly unknown[]): void {
  const seen = new Set<string>();
  const kept = list.splice(from).filter((one) => {
    const id = JSON.stringify(said(one));
    return !seen.has(id) && seen.add(id);
  });
  list.push(...kept);
}

/** The component the names of a file are resolved for. */
interface Owner {
  readonly key: ComponentKey;
  /** The file the names stand in. */
  readonly file: string;
  /** The name of the object the component belongs to. A name of the form `field` is looked for on it. */
  readonly object: string;
}

/**
 * The objects that a field of Salesforce of every object leads to, by their folded names: the owner of a record, who
 * created it and who changed it last, and its record type. A custom object has such a field without a file.
 */
const EVERY_OBJECT_LEADS_TO: ReadonlySet<string> = new Set(['user', 'group', 'recordtype']);

/**
 * Resolves the names one element holds against the model. Gives one reference for each name that was reached,
 * and an issue for each path that could not be walked to its end. `origin` is the reader that found the names.
 *
 * The field `Id` at the end of a path gives no reference: it cannot be changed or deleted, so nothing depends
 * on it in a way that matters. The relationships before it are read all the same.
 */
export function resolveReferences(
  model: ObjectModel,
  owner: Owner,
  raw: readonly RawReference[],
  origin: ReferenceOrigin,
  actions: InvocableActions = new Map(),
): { references: Reference[]; issues: AnalysisIssue[] } {
  const references: Reference[] = [];
  const issues: AnalysisIssue[] = [];
  /**
   * `more` is what the reference says beyond how the source names its target: for a field that was not found,
   * and so has no key, the object it was looked for on.
   */
  const add = (
    at: NameAt,
    target: Target,
    kind: Reference['kind'],
    one: Raw,
    more: Readonly<Record<string, string>> = {},
  ): void => {
    const { object, ...rest } = more;
    references.push(
      validateReference({
        from: owner.key,
        to: target.to,
        toType: target.toType,
        toNameRaw: at.name,
        kind,
        origin,
        confidence: one.tier ?? 'confirmed',
        resolution: target.resolution,
        location: { file: owner.file, line: at.line, column: at.column },
        attrs: {
          via: one.via,
          ...(one.op === undefined ? {} : { op: one.op }),
          ...(one.values === undefined ? {} : { values: [...one.values] }),
          ...(one.access === undefined ? {} : { access: [...one.access] }),
          ...(one.muted === undefined ? {} : { muted: true }),
          ...(one.profile === undefined ? {} : { profile: one.profile }),
          ...rest,
          ...(target.to === null && object !== undefined ? { object } : {}),
        },
      }),
    );
  };

  /**
   * Says that the names after `last` were not followed, because nothing says which object `last` leads to.
   * `endsAt` is what the path ends at: a field, or the object of a record an element writes or deletes as a whole.
   */
  const notFollowed = (
    last: NameAt,
    rest: readonly NameAt[],
    leads: 'leads to' | 'holds',
    endsAt: EndsAt,
    /** The names are a field of the object at the end, which the file names apart from the relationship. */
    apart = false,
  ): void => {
    if (endsAt === 'field' && onlyId(rest)) return;
    // A formula can hold a path of any length. The issue shows the start of what was not followed.
    const names = rest.slice(0, MOST_NAMES_SHOWN).map((at) => at.name);
    const shown = `"${cut(names.join('.'), LONGEST_PATH_SHOWN)}"`;
    const what =
      names.length === 0
        ? 'the record it names is of no known object'
        : apart
          ? `its field ${shown} was not followed`
          : `${shown} after it was not followed`;
    issues.push({
      severity: 'warning',
      code: 'PATH_NOT_FOLLOWED',
      message: `${owner.file}, line ${String(last.line)}: it is not known which object "${cut(last.name, LONGEST_TEXT_SHOWN)}" ${leads}, so ${what}.`,
      componentKey: owner.key,
      details: {
        path: owner.file,
        line: last.line,
        column: last.column,
        [leads === 'holds' ? 'resource' : 'relationship']: last.name,
        notFollowed: names,
        endsAt,
        origin,
      },
    });
  };

  /**
   * Says that Salesforce names a class by its id, as it names the class of an Apex action it gives no name of, and that
   * the snapshot lists no class with that id, as a snapshot of a repository lists none (decision record 0202).
   */
  const byIdNotFound = (at: NameAt, name: string): void => {
    issues.push({
      severity: 'warning',
      code: 'NAME_NOT_READ',
      message: `${owner.file}, line ${String(at.line)}: "${cut(name, LONGEST_TEXT_SHOWN)}" names a class by its id, and the snapshot lists no class with that id. It is not read.`,
      componentKey: owner.key,
      details: { path: owner.file, line: at.line, column: at.column },
    });
  };

  /** Says that nothing says which object the names are a field of, so that they were not followed. */
  const nothingSays = (names: readonly NameAt[], endsAt: EndsAt): void => {
    const [first] = names;
    if (first === undefined || (endsAt === 'field' && onlyId(names))) return;
    issues.push({
      severity: 'warning',
      code: 'PATH_NOT_FOLLOWED',
      message: `${owner.file}, line ${String(first.line)}: nothing says which object "${cut(names.map((at) => at.name).join('.'), LONGEST_PATH_SHOWN)}" is a field of, so it was not followed.`,
      componentKey: owner.key,
      details: {
        path: owner.file,
        line: first.line,
        column: first.column,
        notFollowed: names.slice(0, MOST_NAMES_SHOWN).map((at) => at.name),
        endsAt,
        origin,
      },
    });
  };

  /**
   * A value of a record of a custom metadata type. The value of a relationship is a name, at the tier
   * `confirmed`. A text is a name only where it is exactly the name of a field that a file of the snapshot
   * defines, as `Object.Field`, as a field of an object the record names, or alone as `Name__pc`, which only an
   * account shows, of the contact (decision record 0216), and then `probable`. A value of a field that no file that
   * was read defines is read as a text where the file of the record gives it the type `xsd:string` (decision record
   * 0224). One name of such a field can be what a relationship holds, whatever it names as a text, and the warning
   * says so.
   */
  const recordValue = (one: Extract<RawReference, { form: 'record-value' }>): void => {
    const facts = model.facts(one.start, one.field);
    const [first, second] = one.names;
    if (first === undefined) return;
    /** The field the value names as a text, if any. Says whether it named one. */
    const asText = (): boolean => {
      const text: Raw = { via: 'text', tier: 'probable' };
      if (second !== undefined) {
        const field = model.field(first.name, second.name);
        if (isDefined(field)) add(second, field, 'references', text);
        return isDefined(field);
      }
      const named = new Map<string, string>();
      for (const [field, value] of one.record) {
        if (relationshipTo(model.facts(one.start, field)) === 'entitydefinition' && ONE_NAME.test(value)) {
          named.set(foldName(value), value);
        }
      }
      // Only an account shows a field so: it is the custom field of the same name of the contact of a person account.
      // So the name says its object, whatever the record names (decision record 0216).
      if (PERSON_ACCOUNT_FIELD.test(first.name)) named.set('account', 'Account');
      // Two objects can show one field, as an account and a person account do, and it is named once.
      const fields = new Set<ComponentKey | null>();
      for (const object of named.values()) {
        const field = model.field(object, first.name);
        if (!isDefined(field) || fields.has(field.to)) continue;
        fields.add(field.to);
        add(first, field, 'references', text);
      }
      return fields.size > 0;
    };
    if (facts === undefined) {
      // Without the file of the field nothing says whether the value names an object, a field, a record or nothing
      // (issue 86). Where the file of the record says that it is a text, it is read as one (decision record 0224).
      const read = one.typed && asText();
      // A relationship holds one name, so a text of two names is a text and nothing else. One name can be what a
      // relationship holds, also where it names a field as a text. Only a field as an account shows it is the same
      // field either way: no object and no record is named so.
      if (one.typed && second !== undefined) return;
      if (read && PERSON_ACCOUNT_FIELD.test(first.name)) return;
      const value = one.names.map((at) => at.name).join('.');
      issues.push({
        severity: 'warning',
        code: 'NAME_NOT_READ',
        message: `${owner.file}, line ${String(first.line)}: nothing the snapshot read says what the field "${cut(one.field, LONGEST_TEXT_SHOWN)}" of "${cut(one.start, LONGEST_TEXT_SHOWN)}" is, so what its value "${cut(value, LONGEST_TEXT_SHOWN)}" names is not known. ${read ? 'It is read as a text.' : 'It is not read.'}`,
        componentKey: owner.key,
        details: { path: owner.file, line: first.line, column: first.column, field: one.field },
      });
      return;
    }
    const target = relationshipTo(facts);
    if (target !== null) {
      // Salesforce accepts only a name as the value of a relationship.
      if (second !== undefined) return;
      if (target === 'entitydefinition') add(first, model.object(first.name), 'references', one);
      else if (target === 'fielddefinition') {
        // The name of the field alone. The object is the value of the field the file of the relationship names.
        // `Id` gives no reference, as at the end of a path, so it needs no object (decision record 0082).
        const controlling = facts.controllingField ?? '';
        const object = one.record.get(foldName(controlling.slice(controlling.lastIndexOf('.') + 1)));
        if (foldName(first.name) === 'id') return;
        if (object === undefined || !ONE_NAME.test(object)) nothingSays([first], 'field');
        else add(first, model.field(object, first.name), 'references', one, { object });
      } else if (target.endsWith('__mdt')) {
        // A record of another type, named without its type. A record named with its type and the suffix is of the
        // same type (`analyse.ts`), so it is found under that name where the snapshot holds no other.
        const type = facts.referenceTo[0] ?? '';
        const named = model.component('CustomMetadata', `${type.slice(0, -'__mdt'.length)}.${first.name}`);
        const suffixed = model.component('CustomMetadata', `${type}.${first.name}`);
        add(
          first,
          named.resolution !== 'resolved' && suffixed.resolution === 'resolved' ? suffixed : named,
          'references',
          one,
        );
      }
      return;
    }
    if (holdsText(facts)) asText();
  };

  /**
   * Walks relationships from an object. Gives the object at the end, or `null` where a relationship leads to no
   * known object. With `step`, each relationship is a read of the field behind it, and an issue says where the
   * walk ended. Without, nothing is recorded: another reference holds the same names.
   */
  const through = (start: string, names: readonly (NameAt & PathHint)[], step: Raw | null): string | null => {
    let current = start;
    for (const [index, at] of names.entries()) {
      const { field, leadsTo } = model.relationship(current, at.name);
      if (step !== null) add(at, field, 'reads', step, { object: current });
      // The object a relationship says it leads to is believed before the model, as in `walkPath`.
      const next = at.leadsTo ?? leadsTo;
      if (next === null) {
        if (step !== null) notFollowed(at, names.slice(index + 1), 'leads to', 'object');
        return null;
      }
      current = next;
    }
    return current;
  };

  /**
   * The table behind the joins of a report type, from its object on, or `null` where it is not known where one of them
   * leads. Nothing is recorded: the reference of each join says what it found.
   */
  const tableBehind = (start: string, joins: readonly string[]): Table | null => {
    let current: Table | null = tableOf(start);
    for (const name of joins) current = current === null ? null : join(model, current, name);
    return current;
  };

  /**
   * The name of the field that a column alone names on an object. A lookup field of Salesforce is named by its
   * relationship, also where only the object says that it has the field: `CampaignMemberRecordType` of a campaign.
   */
  const fieldOf = (object: string, { name, resolveAs }: NameAt & PathHint): string => {
    if (resolveAs !== undefined || isCustomName(name) || model.fieldOn(object, name).is === 'defined') {
      return resolveAs ?? name;
    }
    const lookup = lookupFieldOf(name);
    return model.fieldOn(object, lookup).is === 'defined' ? lookup : name;
  };

  /**
   * A field that a report type lists. A lookup field can say the object of the record it leads to, `WorkItem-Case`: the
   * names after it are read on that object where it is one that is known, and are not followed otherwise.
   */
  const column = (one: Extract<RawReference, { form: 'column' }>): void => {
    const table = tableBehind(one.start, one.joins);
    const [object, ...others] = table?.objects ?? [];
    const [first, ...rest] = one.names;
    if (table === null || object === undefined || first === undefined) {
      nothingSays(one.names, 'field');
      return;
    }
    // A lookup field that is said to lead to an object that is not known ends what is followed.
    const end = one.names.findIndex((at) => at.leadsTo !== undefined && !model.isObject(at.leadsTo));
    const last = one.names[end];
    const lookup = lookupFieldOf(last?.asRelationship ?? '');
    const followed = last === undefined ? one.names : [...one.names.slice(0, end), { ...last, resolveAs: lookup }];
    const kind = last === undefined ? 'references' : 'reads';
    // That the lookup field leads to that object is no more than probable, and so is what is read on it.
    const said = one.names.findIndex((at) => at.leadsTo !== undefined);
    const probableAfter = said === -1 ? {} : { probableAfter: said };
    /** The name of the field that the column, or a column through a lookup field, names on this object. */
    const nameOn = (of: string): string =>
      rest.length === 0 ? fieldOf(of, first) : lookupFieldOf(first.asRelationship ?? first.name);
    /** The column as a field of this object. */
    const on = (start: string, tier: 'confirmed' | 'probable' | 'possible'): void => {
      const names = rest.length === 0 ? [{ ...first, resolveAs: nameOn(start) }] : followed;
      const less = tier === 'confirmed' ? {} : { tier };
      path({ form: 'path', start, names, kind, via: one.via, ...less, ...probableAfter });
      if (last !== undefined) notFollowed(last, one.names.slice(end + 1), 'leads to', 'field');
    };
    const tier = table.guessed ? 'probable' : 'confirmed';
    if (others.length === 0) {
      on(object, tier);
      return;
    }

    // A campaign history: the first name is a field of the campaign member or of the campaign.
    if (onlyId(one.names)) return;
    const having = table.objects.map((of) => ({ of, is: model.fieldOn(of, nameOn(of)).is }));
    const defined = having.filter(({ is }) => is === 'defined');
    // A field of a package that neither is known to have can be on either of them: no file of the snapshot has to hold
    // it, and a description lacks what the user may not see. So can the record type, which every object can have.
    const either = namespaceOf(first.name) !== null || foldName(nameOn(object)) === 'recordtypeid';
    const can = defined.length === 0 && either ? having : defined;
    const [only, ...more] = can;
    if (only === undefined) {
      // A custom field that neither of them has is not found, as on any other object.
      if (isCustomName(first.name)) on(object, tier);
      else nothingSays(one.names, 'field');
    } else if (more.length === 0) {
      // Where nothing says that the other one lacks the field, it is no more than probable.
      const sure = having.every((of) => of === only || of.is === 'absent');
      on(only.of, sure ? tier : 'probable');
    } else {
      // Both have it. What their paths have in common behind the first name is said once.
      const before = [references.length, issues.length] as const;
      for (const { of } of can) on(of, 'possible');
      once(references, before[0], ({ to, toType, kind, location }) => [
        to,
        toType,
        kind,
        location?.line,
        location?.column,
      ]);
      once(issues, before[1], ({ message }) => [message]);
    }
  };

  /**
   * Says that it is not known which object a child relationship of the object `of` leads to. The reference that is
   * missing is to a lookup field whose name is not known either, so the warning says nothing of its end, and bears
   * on every answer about what refers to a component (decision records 0074 and 0077).
   */
  const unknownChild = (at: NameAt, of: string, child = true): void => {
    const what = child ? 'child relationship' : 'relationship';
    issues.push({
      severity: 'warning',
      code: 'PATH_NOT_FOLLOWED',
      message: `${owner.file}, line ${String(at.line)}: it is not known which object the ${what} "${cut(at.name, LONGEST_TEXT_SHOWN)}" of "${cut(of, LONGEST_TEXT_SHOWN)}" leads to, so it was not followed.`,
      componentKey: owner.key,
      details: {
        path: owner.file,
        line: at.line,
        column: at.column,
        relationship: at.name,
        notFollowed: [],
        origin,
      },
    });
  };

  /**
   * The field of an object that leads to another, where a file does not name it: the files of the fields of the
   * object say where each leads. Salesforce documents such a column for the two master-detail fields of an object: a
   * related list of one shows fields of the record of the other. So a master-detail field that leads to the other
   * object, alone, is `probable`, where the files name every field of the object that leads to another: where the
   * object is a custom one, the file of the field the list is made of is in the snapshot, as the fields of a package
   * are not in a repository, and the other object is none that a field of Salesforce of every object leads to
   * (`EVERY_OBJECT_LEADS_TO`). Anything else that leads there is `possible`: a lookup field, each of several fields,
   * and any field where the files do not name every one. Where the files name every one and no master-detail field
   * leads there, the list can show the column through another field, as through the object a master-detail field
   * leads to: a warning names the fields that got no reference.
   */
  const lookupTo = (one: Extract<RawReference, { form: 'lookup-to' }>): void => {
    const object = foldName(one.at.name);
    // A column with the name of the object of the list in front is a field of that object, which is read as one.
    if (object === foldName(one.child)) return;
    const own = model.field(one.child, one.own.name);
    const leads = (lookup: LookupOf): boolean => lookup.leadsTo.some((name) => foldName(name) === object);
    // The field the list is made of leads to the record the layout is of, and has a reference of its own.
    const lookups = model.lookups(one.child);
    const others = lookups.filter((lookup) => lookup.field.to !== own.to);
    const leading = others.filter(leads);
    const whole = isCustomName(one.child) && isDefined(own) && !EVERY_OBJECT_LEADS_TO.has(object);
    const [first] = leading;
    const sure = whole && leading.length === 1 && first?.masterDetail === true;
    for (const lookup of leading)
      add(one.at, lookup.field, 'references', { ...one, tier: sure ? 'probable' : 'possible' });
    // Where the files do not name every field, the one the column is shown through can be one without a file, which
    // nothing can delete or change. Where a master-detail field leads there, it is the field Salesforce documents,
    // and where the field the list is made of does, the column shows the record the layout is of.
    const through = others.filter((lookup) => !leads(lookup));
    const explained = lookups.some((lookup) => leads(lookup) && (lookup.masterDetail || lookup.field.to === own.to));
    if (!whole || explained || through.length === 0) return;
    const child = cut(one.child, LONGEST_TEXT_SHOWN);
    const shown = cut(one.at.name, LONGEST_TEXT_SHOWN);
    issues.push({
      severity: 'warning',
      code: 'PATH_NOT_FOLLOWED',
      message:
        leading.length === 0
          ? `${owner.file}, line ${String(one.at.line)}: no file says that a field of "${child}" leads to "${shown}", so it is not known through which of its fields the related list shows it.`
          : `${owner.file}, line ${String(one.at.line)}: no master-detail field of "${child}" leads to "${shown}", so it is not known whether the related list shows it through a lookup field that leads there or through another of its fields.`,
      componentKey: owner.key,
      details: {
        path: owner.file,
        line: one.at.line,
        column: one.at.column,
        object: one.child,
        leadsTo: one.at.name,
        notFollowed: through.slice(0, MOST_NAMES_SHOWN).map((lookup) => lookup.name),
        endsAt: 'field',
        origin,
      },
    });
  };

  /**
   * Says that the first name of a merge field is no object the snapshot knows, so that the names after it were not
   * read (decision record 0229). The name can be one that the code hands to the template, or one that stands for
   * something this version does not know.
   */
  const noObject = (first: NameAt, names: readonly NameAt[]): void => {
    const named = [first, ...names].map((at) => at.name).join('.');
    issues.push({
      severity: 'warning',
      code: 'NAME_NOT_READ',
      message: `${owner.file}, line ${String(first.line)}: a merge field names "${cut(named, LONGEST_PATH_SHOWN)}", and the snapshot knows no object "${cut(first.name, LONGEST_TEXT_SHOWN)}". It is not read.`,
      componentKey: owner.key,
      details: { path: owner.file, line: first.line, column: first.column },
    });
  };

  /** A path of names from an object: relationships, and a field at the end. */
  const path = (one: Extract<RawReference, { form: 'path' }>): void => {
    if (one.ifObject !== undefined && !model.isObject(one.start)) {
      noObject(one.ifObject, one.names);
      return;
    }
    const silent = one.silent ?? 0;
    const walk = walkPath(
      model,
      one.start,
      one.names.map((at) => at.name),
      one.names,
    );
    walk.steps.forEach((target, index) => {
      const at = one.names[index];
      const on = walk.on[index];
      if (at === undefined || on === undefined || index < silent) return;
      const last = index === one.names.length - 1;
      if (last && foldName(at.name) === 'id') return;
      const value = last && one.value !== undefined ? { value: one.value } : {};
      const less = one.tier === undefined && index > (one.probableAfter ?? index);
      const raw = less ? { ...one, tier: 'probable' as const } : one;
      add(at, target, last ? one.kind : (one.through ?? 'reads'), raw, { object: on, ...value });
      if (last && one.and !== undefined) add(at, target, one.and, raw, { object: on });
    });
    const last = one.names[walk.steps.length - 1];
    // A path that stops within its silent names says so too: the reference that holds those names says that
    // the record is of no known object, and not which of its fields the element names (decision record 0074).
    // Where it stops at the last of them, the names after it are those the element names apart from the record.
    if (!walk.complete && last !== undefined) {
      const apart = silent > 0 && walk.steps.length === silent;
      notFollowed(last, one.names.slice(walk.steps.length), 'leads to', 'field', apart);
    }
  };

  /** The action of the class of this name, where the snapshot holds the class and it has one. */
  const actionOf = (name: string): InvocableAction | undefined => {
    const { to } = model.component('ApexClass', name);
    return to === null ? undefined : actions.get(to);
  };
  const ofVariable = (variable: InvocableVariable): Target => ({
    to: variable.key,
    toType: 'ApexClass',
    resolution: 'resolved',
  });

  /**
   * A result of an Apex action and the names after it. The result is read. The names after it are a path from the
   * object of the record it holds: its type where that is an object, and for a generic type the object the element
   * maps it to. Where the class, the result or its object is not known, they are not followed, as before
   * Phase 3 for every action. A record element names the record itself, or a field of it after the relationships
   * the record is named with (`record` and `silent`).
   */
  const actionOutput = (one: Extract<RawReference, { form: 'action-output' }>): void => {
    const silent = one.silent ?? 0;
    // What is not followed where the object is not known: the names after `after`, which end at a field or, for the
    // record of a record element, at an object. A field of such an element stands after the names of the record,
    // which the reference of the record reports, as it did before Phase 3.
    const notKnown = (after: NameAt, names: readonly NameAt[]): void => {
      if (one.silent === undefined) notFollowed(after, names, 'holds', one.record === true ? 'object' : 'field');
      else notFollowed(one.names[silent - 1] ?? one.variable, one.names.slice(silent), 'holds', 'field');
    };
    const variable = actionOf(one.action)?.outputs.get(foldName(one.variable.name));
    if (variable === undefined) {
      if (one.names.length > 0 || one.record === true) notKnown(one.after, [one.variable, ...one.names]);
      return;
    }
    const step: Raw = {
      via: one.record === true ? 'path' : one.via,
      ...(one.tier === undefined ? {} : { tier: one.tier }),
    };
    if (one.silent === undefined) add(one.variable, ofVariable(variable), 'reads', step);
    if (one.names.length === 0 && one.record !== true) return;
    const type = variable.type;
    const object =
      type === null
        ? null
        : foldName(type) === 'sobject'
          ? (one.objects.get(foldName(one.variable.name)) ?? null)
          : model.isObject(type)
            ? type
            : null;
    if (object === null) notKnown(one.variable, one.names);
    else if (one.record === true) {
      const end = through(object, one.names, step);
      if (end !== null) add(one.names.at(-1) ?? one.variable, model.object(end), 'references', one);
    } else {
      const { kind, and, value, names, via, tier } = one;
      path({
        form: 'path',
        start: object,
        names,
        kind,
        via,
        silent,
        ...(and === undefined ? {} : { and }),
        ...(value === undefined ? {} : { value }),
        ...(tier === undefined ? {} : { tier }),
      });
    }
  };

  /**
   * A field alone after a record that can be of several objects: it is read on each of them that a file of the
   * snapshot or a description of the org says has it, at `possible`, or at `probable` where it is one. True where that is every object that can have
   * it, or where the field is `Id`, which gives no reference. False where none has it, or where one of them may have
   * it and nothing says whether, as a standard field of an object the org did not describe: then it is not followed,
   * as before, beside what was read (decision record 0167).
   */
  const oneOf = (one: Extract<RawReference, { form: 'unfollowed' }>): boolean => {
    const [field, ...more] = one.names;
    if (one.oneOf === undefined || field === undefined || more.length > 0) return false;
    if (onlyId(one.names)) return true;
    const possible: Raw = { ...one, tier: one.oneOf.length === 1 ? 'probable' : 'possible' };
    const value = one.value === undefined ? {} : { value: one.value };
    let found = false;
    let unknown = false;
    for (const object of one.oneOf) {
      const on = model.fieldOn(object, field.name);
      if (on.is === 'unknown') unknown = true;
      if (on.is !== 'defined') continue;
      add(field, on.target, 'reads', possible, value);
      found = true;
    }
    return found && !unknown;
  };

  for (const one of raw) {
    if (one.form === 'object') add(one.at, model.object(one.at.name), one.kind ?? 'references', one);
    else if (one.form === 'field') {
      add(one.at, model.field(owner.object, one.at.name), 'references', one, { object: owner.object });
    } else if (one.form === 'component') {
      const name = one.fullName ?? one.at.name;
      const target = model.component(one.type, name);
      if (one.whereDefined === true && target.resolution !== 'resolved') continue;
      if (one.type === 'ApexClass' && target.resolution === 'unresolved' && CLASS_BY_ID.test(name)) {
        byIdNotFound(one.at, name);
        continue;
      }
      const other =
        one.orType === undefined || target.resolution === 'resolved' ? null : model.component(one.orType, name);
      add(one.at, other?.resolution === 'resolved' ? other : target, one.kind ?? 'references', one);
      const action = one.invocable === true ? actionOf(name) : undefined;
      if (action !== undefined) {
        add(one.at, { to: action.method, toType: 'ApexClass', resolution: 'resolved' }, one.kind ?? 'calls', one);
      }
    } else if (one.form === 'action-variable') {
      const action = actionOf(one.action);
      const variable = (one.side === 'input' ? action?.inputs : action?.outputs)?.get(foldName(one.at.name));
      if (variable !== undefined) add(one.at, ofVariable(variable), one.side === 'input' ? 'writes' : 'reads', one);
    } else if (one.form === 'action-output') {
      actionOutput(one);
    } else if (one.form === 'parent-field') {
      const step: Raw = { via: 'path', ...(one.tier === undefined ? {} : { tier: one.tier }) };
      const { field, leadsTo } = model.relationship(one.start, relationshipOf(one.through.name));
      add(one.through, field, 'reads', step, { object: one.start });
      // The parent is never the object itself: without a description the model takes `Parent` for it, which is wrong
      // for the parent of a comment or an email of a case, and a hierarchy field leads there too. Then where it leads
      // is not known.
      if (leadsTo === null || foldName(leadsTo) === foldName(one.start)) {
        notFollowed(one.through, [one.at], 'leads to', 'field', true);
      } else add(one.at, model.field(leadsTo, one.at.name), 'writes', one, { object: leadsTo });
    } else if (one.form === 'record') {
      // A relationship on the way is written as in any path of a flow.
      const step: Raw = { via: 'path', ...(one.tier === undefined ? {} : { tier: one.tier }) };
      const object = through(one.start, one.names, step);
      if (object !== null) add(one.at, model.object(object), 'references', one);
    } else if (one.form === 'record-type') {
      // The path that leads to the record type is a reference of its own, which reports what it finds.
      const object = through(one.start, one.names, null);
      const target = object === null ? null : model.component('RecordType', `${object}.${one.at.name}`);
      // A text is a name only where it names something: the snapshot holds the record type, or it is no reference.
      if (target?.resolution === 'resolved') add(one.at, target, 'references', one);
    } else if (one.form === 'unfollowed') {
      if (oneOf(one)) continue;
      // The record an element writes or deletes as a whole ends at its object, any other name at a field.
      const endsAt = one.via === 'record' ? 'object' : 'field';
      if (one.after !== null) notFollowed(one.after, one.names, 'holds', endsAt);
      else nothingSays(one.names, endsAt);
    } else if (one.form === 'record-value') {
      recordValue(one);
    } else if (one.form === 'lookup-to') {
      lookupTo(one);
    } else if (one.form === 'join') {
      // Where an earlier join was not followed, its own reference says so.
      const from = tableBehind(one.start, one.joins);
      const to = from === null ? null : join(model, from, one.at.name);
      if (to !== null) add(one.at, to.target, 'references', to.guessed ? { ...one, tier: 'probable' } : one);
      else if (from !== null) unknownChild(one.at, from.objects.join(' or '));
    } else if (one.form === 'child-or-path') {
      const child = model.childRelationship(one.start, one.at.name);
      if (child !== null) add(one.at, child.field, 'references', one);
      else if (model.relationship(one.start, one.at.name).field.resolution !== 'unresolved') {
        const { names, start, tier } = one;
        path({
          form: 'path',
          start,
          names,
          kind: 'reads',
          via: one.via,
          ...(tier === undefined ? {} : { tier }),
        });
      } else unknownChild(one.at, one.start, false);
    } else if (one.form === 'column') column(one);
    else path(one);
  }
  return { references, issues };
}
