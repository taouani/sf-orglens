/**
 * What Salesforce does with what refers to a component that is deleted, or to a field whose data type changes
 * (decision records 0107 and 0122). Each result of an answer about such a change gets a verdict:
 *
 * - `refused`: Salesforce does not save the change while this refers to what it takes away.
 * - `breaks`: Salesforce saves the change, and this fails when it runs, or shows nothing where it showed a value.
 * - `reached`: Salesforce saves the change and this still works, or Salesforce changes it along, or the change does
 *   not reach it: a component nearer to the change is refused or still works.
 * - `unknown`: no rule says.
 *
 * A component that refers to what the change takes away gets a verdict from the rules of `RULES`, by the change, its
 * type, how it names the target (`attrs.via` of the reference) and the type of the target. A component with several
 * such references gets the strongest of their verdicts, in the order of `VERDICTS`. A component that is found through
 * another gets its verdict from that one (`CHAIN`), and a class, a flow or a constructor found beside its member,
 * element or initialiser the strongest of theirs.
 *
 * The rules are what the documentation of Salesforce says, or what follows from how Salesforce saves a component.
 * Each has a test, and those that answer key v5 holds a case of are held against the validations of the test org.
 */
import type { ComponentKey } from '../core/keys.ts';
import type { Reference } from '../core/references.ts';

/** The verdicts, strongest first. */
export const VERDICTS = ['refused', 'breaks', 'unknown', 'reached'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** A change that an impact question can ask about: a delete, or a change of the data type of a field to `to`. */
export type ImpactChange = { readonly kind: 'delete' } | { readonly kind: 'type'; readonly to: string };

/**
 * The data types a field can be given, as the Metadata API writes them. A change of type names one of them.
 * `FIELD_TYPES` holds them in the order of the code units.
 */
export const FIELD_TYPES = [
  'AutoNumber',
  'Checkbox',
  'Currency',
  'Date',
  'DateTime',
  'Email',
  'EncryptedText',
  'ExternalLookup',
  'Hierarchy',
  'Html',
  'IndirectLookup',
  'Location',
  'LongTextArea',
  'Lookup',
  'MasterDetail',
  'MetadataRelationship',
  'MultiselectPicklist',
  'Number',
  'Percent',
  'Phone',
  'Picklist',
  'Summary',
  'Text',
  'TextArea',
  'Time',
  'Url',
] as const;

/** A line of the rules. */
export interface VerdictRule {
  readonly change: ImpactChange['kind'];
  /** The type of the component that refers: `Apex` for a class or a trigger and everything below one. */
  readonly from: string;
  /** How it names the target, as `attrs.via` of the reference says. `null`: in any way. */
  readonly via: string | null;
  /** The type of the target of the reference. `null`: any type. */
  readonly to: string | null;
  readonly verdict: Exclude<Verdict, 'unknown'>;
  /** For a change of type: the types it can be changed to for which the rule does not hold, which leave `unknown`. */
  readonly unlessTo?: readonly string[];
  /** Why, in a sentence that an answer shows. */
  readonly why: string;
  /** Where the rule comes from. */
  readonly source: string;
}

const NAMED =
  'How Salesforce deletes a component: it refuses while saved Apex or a version of a flow names it, with the problem that it is referenced elsewhere. Run 39 of "Live org" refused every delete of the history that answer key v4 says is refused, though for the delete of the flow and of the external credential its words do not show the cause.';
const TYPED =
  'How Salesforce saves Apex and a flow: it compiles them against the type of each field they name. Not shown by the test org: run 39 refused the change of type of the history with words that do not show the cause.';
const SAVED = 'How Salesforce saves the component: it checks what it names when it is saved.';
const NOT_CHECKED = 'How Salesforce saves the component: it does not check what a text names.';
const GOES_ALONG = 'How Salesforce deletes a component: it takes the entries that name it out of these files.';
const RUN_39 = 'Run 39 of "Live org": Salesforce took the delete in a check-only validation.';
const RUN_51 =
  'Run 51 of "Live org": Salesforce refused the delete of the page in a check-only validation while the application that assigns it was in the org, though its words do not name the application, and took the delete of the application.';
const RUN_55_COMPONENT =
  'Run 55 of "Live org": Salesforce refused the delete of the Visualforce component in a check-only validation while the email template that holds it was in the org, and its problem named the template.';
const RUN_55_MESSAGE =
  'Run 55 of "Live org": Salesforce took the delete of the outbound message in a check-only validation while the version of a flow that sends it was in the org.';
const RUN_83_LAYOUT =
  'Run 83 of "Live org": Salesforce took the change in a check-only validation while the page layout that shows the field so was in the org.';
const DATES = ['Date', 'DateTime'];

/**
 * The rules, by the change, the type of the component that refers, how it names the target and the type of the
 * target. The most specific line holds: one with the target, then one with the way, then one for every way.
 */
export const RULES: readonly VerdictRule[] = [
  // Apex: Salesforce compiles a class or a trigger and keeps what it names.
  ...['field', 'soql', 'sosl', 'token', 'type', 'new', 'call', 'dml', 'declaration'].map((via): VerdictRule => ({
    change: 'delete',
    from: 'Apex',
    via,
    to: null,
    verdict: 'refused',
    why: 'Apex names it in code, and Salesforce does not delete what a class or a trigger names.',
    source: NAMED,
  })),
  {
    change: 'delete',
    from: 'Apex',
    via: 'text',
    to: null,
    verdict: 'breaks',
    why: 'Apex names it only in a text, which nothing checks before the code runs.',
    source: NOT_CHECKED,
  },
  {
    change: 'delete',
    from: 'Apex',
    via: 'credential',
    to: null,
    verdict: 'breaks',
    why: 'Apex names the credential in the text of an address, which nothing checks before the callout runs.',
    source: NOT_CHECKED,
  },
  // Aura components.
  {
    change: 'delete',
    from: 'AuraDefinitionBundle',
    via: 'attribute',
    to: 'ApexClass',
    verdict: 'refused',
    why: 'The markup names the class as its controller, and Salesforce does not delete the controller of a component.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'AuraDefinitionBundle',
    via: 'attribute',
    to: 'CustomField',
    verdict: 'breaks',
    why: 'The markup names it in the text of an attribute, which nothing checks before the component runs.',
    source: NOT_CHECKED,
  },
  {
    change: 'delete',
    from: 'AuraDefinitionBundle',
    via: 'merge-field',
    to: null,
    verdict: 'refused',
    why: 'The markup names it in an expression, and Salesforce does not delete what the markup of a component names.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'AuraDefinitionBundle',
    via: 'tag',
    to: null,
    verdict: 'refused',
    why: 'The markup holds it, and Salesforce does not delete a component the markup of another holds.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'AuraDefinitionBundle',
    via: 'text',
    to: null,
    verdict: 'breaks',
    why: 'The JavaScript names it in a text, which nothing checks before the component runs.',
    source: NOT_CHECKED,
  },
  // Lightning web components.
  {
    change: 'delete',
    from: 'LightningComponentBundle',
    via: 'import',
    to: null,
    verdict: 'refused',
    why: 'A module imports it, and Salesforce does not delete what a module imports.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'LightningComponentBundle',
    via: 'tag',
    to: null,
    verdict: 'refused',
    why: 'The template holds it, and Salesforce does not delete a component the template of another holds.',
    source: SAVED,
  },
  // Fields, records of custom metadata, field sets.
  {
    change: 'delete',
    from: 'CustomField',
    via: 'formula',
    to: null,
    verdict: 'refused',
    why: 'The formula of a field names it, and Salesforce does not delete what a formula names.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'CustomField',
    via: 'value-set',
    to: null,
    verdict: 'refused',
    why: 'A picklist field takes its values from it, and Salesforce does not delete a global value set a field uses.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'CustomMetadata',
    via: 'value',
    to: null,
    verdict: 'refused',
    why: 'A relationship field of a record of custom metadata points at it, and Salesforce does not delete what such a field points at.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'FieldSet',
    via: 'listed-field',
    to: null,
    verdict: 'refused',
    why: 'A field set lists it, and Salesforce does not delete a field a field set lists.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'EmailTemplate',
    via: 'merge-field',
    to: null,
    verdict: 'breaks',
    why: 'The template names it in a merge field, which nothing checks: the merge field stays empty.',
    source: NOT_CHECKED,
  },
  {
    change: 'delete',
    from: 'EmailTemplate',
    via: 'tag',
    to: null,
    verdict: 'refused',
    why: 'The markup of the template holds it, and Salesforce does not delete a Visualforce component an email template holds.',
    source: RUN_55_COMPONENT,
  },
  // Flows: Salesforce keeps what a version of a flow names, in any way but a text it compares and an outbound message it
  // sends (run 55).
  {
    change: 'delete',
    from: 'Flow',
    via: null,
    to: null,
    verdict: 'refused',
    why: 'A flow names it, and Salesforce does not delete what a version of a flow names.',
    source: NAMED,
  },
  {
    change: 'delete',
    from: 'Flow',
    via: 'text',
    to: null,
    verdict: 'breaks',
    why: 'The flow compares a text with its name, which nothing checks.',
    source: NOT_CHECKED,
  },
  {
    change: 'delete',
    from: 'Flow',
    via: 'action',
    to: 'WorkflowOutboundMessage',
    verdict: 'breaks',
    why: 'A flow sends it as an action, and Salesforce deletes an outbound message a version of a flow sends: the action fails when the flow runs.',
    source: RUN_55_MESSAGE,
  },
  // Named credentials, quick actions, report types, validation rules.
  {
    change: 'delete',
    from: 'NamedCredential',
    via: 'credential',
    to: null,
    verdict: 'refused',
    why: 'The named credential signs in with it, and Salesforce does not delete an external credential a named credential uses.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'QuickAction',
    via: 'formula',
    to: null,
    verdict: 'refused',
    why: 'A value the quick action sets reads it in a formula, and Salesforce does not delete what a formula names.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'ReportType',
    via: 'listed-field',
    to: null,
    verdict: 'reached',
    why: 'Salesforce takes the field out of the layout of the report type.',
    source: GOES_ALONG,
  },
  ...['formula', 'display-field'].map((via): VerdictRule => ({
    change: 'delete',
    from: 'ValidationRule',
    via,
    to: null,
    verdict: 'refused',
    why: 'The formula of a validation rule names it, and Salesforce does not delete what a formula names.',
    source: SAVED,
  })),
  // Workflow rules and their actions.
  {
    change: 'delete',
    from: 'WorkflowAlert',
    via: 'template',
    to: null,
    verdict: 'refused',
    why: 'An email alert sends the template, and Salesforce does not delete a template an alert sends.',
    source: SAVED,
  },
  {
    change: 'delete',
    from: 'WorkflowOutboundMessage',
    via: 'listed-field',
    to: null,
    verdict: 'refused',
    why: 'An outbound message sends it, and Salesforce does not delete a field an outbound message sends.',
    source: SAVED,
  },
  ...['filter', 'formula'].map((via): VerdictRule => ({
    change: 'delete',
    from: 'WorkflowRule',
    via,
    to: null,
    verdict: 'refused',
    why: 'The criteria of a workflow rule name it, and Salesforce does not delete what they name.',
    source: SAVED,
  })),
  {
    change: 'delete',
    from: 'WorkflowRule',
    via: 'action',
    to: null,
    verdict: 'reached',
    why: 'A workflow rule runs it as an action, and loses only that action.',
    source: RUN_39,
  },
  // An application: it assigns a Lightning page to the records of an object, and shows tabs (decision record 0162).
  {
    change: 'delete',
    from: 'CustomApplication',
    via: 'action-override',
    to: 'FlexiPage',
    verdict: 'refused',
    why: 'An application assigns it to the records of an object, and Salesforce does not delete a Lightning page an application assigns.',
    source: RUN_51,
  },
  {
    change: 'delete',
    from: 'CustomApplication',
    via: 'tab',
    to: null,
    verdict: 'reached',
    why: 'An application shows it as a tab, and loses only that tab.',
    source: RUN_39,
  },
  // A page layout: Salesforce takes a field off every layout that shows it, and a related list goes with the lookup
  // field that makes it (decision record 0228). No line covers a button, a quick action, a page, an s-control or a
  // canvas app that a layout names: what Salesforce does with the layout then was not measured.
  {
    change: 'delete',
    from: 'Layout',
    via: 'listed-field',
    to: null,
    verdict: 'reached',
    why: 'A page layout shows it, and Salesforce takes it off the layout.',
    source: RUN_83_LAYOUT,
  },
  {
    change: 'delete',
    from: 'Layout',
    via: 'sort',
    to: null,
    verdict: 'reached',
    why: 'A related list of a page layout is sorted by it, and Salesforce takes it off the layout.',
    source: RUN_83_LAYOUT,
  },
  {
    change: 'delete',
    from: 'Layout',
    via: 'related-list',
    to: null,
    verdict: 'reached',
    why: 'A page layout shows the related list it makes, and the list goes with it.',
    source: RUN_83_LAYOUT,
  },
  {
    change: 'delete',
    from: 'Layout',
    via: 'related-record',
    to: null,
    verdict: 'reached',
    why: 'A page layout shows the record it leads to, and Salesforce takes it off the layout.',
    source: RUN_83_LAYOUT,
  },
  // A record type: it lists, for a picklist field, the values its records may have (decision record 0236).
  {
    change: 'delete',
    from: 'RecordType',
    via: 'listed-field',
    to: null,
    verdict: 'reached',
    why: 'A record type lists the values of the field it allows, and Salesforce takes that list out of the record type.',
    source: GOES_ALONG,
  },
  // Permissions: the entry that names the component goes with it.
  ...['Profile', 'PermissionSet', 'MutingPermissionSet'].map((from): VerdictRule => ({
    change: 'delete',
    from,
    via: 'permission',
    to: null,
    verdict: 'reached',
    why: 'The permission goes with it.',
    source: GOES_ALONG,
  })),
  {
    change: 'delete',
    from: 'PermissionSetGroup',
    via: 'group',
    to: null,
    verdict: 'reached',
    why: 'The group holds it, and no longer gives what it gave or mutes what it muted.',
    source: RUN_39,
  },

  // A change of the data type of a field. Salesforce does not change the type of a field that Apex names in code.
  ...['field', 'soql', 'sosl', 'token'].map((via): VerdictRule => ({
    change: 'type',
    from: 'Apex',
    via,
    to: null,
    verdict: 'refused',
    why: 'Apex names it in code, and Salesforce does not change the type of a field a class or a trigger names.',
    source: TYPED,
  })),
  {
    change: 'type',
    from: 'Apex',
    via: 'text',
    to: null,
    verdict: 'breaks',
    why: 'Apex names it in a text, which nothing checks, and the code reads or compares it as of the old type.',
    source: NOT_CHECKED,
  },
  {
    change: 'type',
    from: 'CustomField',
    via: 'formula',
    to: null,
    verdict: 'refused',
    why: 'The formula of a field names it, and Salesforce does not change the type of a field a formula names.',
    source: SAVED,
  },
  {
    change: 'type',
    from: 'Flow',
    via: null,
    to: null,
    verdict: 'refused',
    why: 'A flow names it, and Salesforce does not change the type of a field a version of a flow names.',
    source: TYPED,
  },
  ...['WorkflowRule', 'WorkflowTask'].map((from): VerdictRule => ({
    change: 'type',
    from,
    via: 'time',
    to: null,
    verdict: 'refused',
    unlessTo: DATES,
    why: 'A time counts from it, which only a date or a date and time can be.',
    source: SAVED,
  })),
  {
    change: 'type',
    from: 'EmailTemplate',
    via: 'merge-field',
    to: null,
    verdict: 'reached',
    why: 'A merge field shows the value as a text, whatever its type.',
    source: NOT_CHECKED,
  },
  {
    change: 'type',
    from: 'FieldSet',
    via: 'listed-field',
    to: null,
    verdict: 'reached',
    why: 'A field set lists the field whatever its type.',
    source: SAVED,
  },
  // No line covers the field a related list is sorted by, the lookup field that makes it, nor one whose record a
  // layout shows: each of them has to be of a type that fits what the layout does with it.
  {
    change: 'type',
    from: 'Layout',
    via: 'listed-field',
    to: null,
    verdict: 'reached',
    why: 'A page layout shows the field whatever its type.',
    source: RUN_83_LAYOUT,
  },
  {
    change: 'type',
    from: 'LightningComponentBundle',
    via: 'attribute',
    to: null,
    verdict: 'reached',
    why: 'The base component shows the field as what it is.',
    source: SAVED,
  },
  {
    change: 'type',
    from: 'WorkflowOutboundMessage',
    via: 'listed-field',
    to: null,
    verdict: 'reached',
    why: 'The outbound message sends the value as what it is.',
    source: SAVED,
  },
  ...['Profile', 'PermissionSet', 'MutingPermissionSet'].map((from): VerdictRule => ({
    change: 'type',
    from,
    via: 'permission',
    to: null,
    verdict: 'reached',
    why: 'The permission stays.',
    source: SAVED,
  })),
];

/** The type of a key, and `Apex` for a class or a trigger and everything below one. */
function groupOf(key: ComponentKey): string {
  const type = key.slice(0, key.indexOf(':'));
  return type === 'ApexClass' || type === 'ApexTrigger' ? 'Apex' : type;
}

/** The text of `attrs.via` of a reference, or `null` where it has none. */
const viaOf = (reference: Pick<Reference, 'attrs'>): string | null => {
  const via = reference.attrs?.['via'];
  return typeof via === 'string' ? via : null;
};

/** The rule that holds for a reference on a change, or `undefined` where none does. */
export function ruleFor(
  change: ImpactChange,
  reference: Pick<Reference, 'from' | 'toType' | 'attrs'>,
): VerdictRule | undefined {
  const from = groupOf(reference.from);
  const via = viaOf(reference);
  const lines = RULES.filter((rule) => rule.change === change.kind && rule.from === from);
  return (
    lines.find((rule) => rule.via !== null && rule.via === via && rule.to === reference.toType) ??
    lines.find((rule) => rule.via !== null && rule.via === via && rule.to === null) ??
    lines.find((rule) => rule.via === null && rule.to === null)
  );
}

/** A verdict with the sentence that says why. */
export interface Judgement {
  readonly verdict: Verdict;
  readonly why: string;
}

/** The verdict of one reference on a change, with the sentence that says why. */
export function judgeReference(
  change: ImpactChange,
  reference: Pick<Reference, 'from' | 'toType' | 'attrs'>,
): Judgement {
  const rule = ruleFor(change, reference);
  if (rule === undefined) {
    const via = viaOf(reference);
    const type = reference.from.slice(0, reference.from.indexOf(':'));
    return {
      verdict: 'unknown',
      why: `No rule covers how ${type} names ${reference.toType}${via === null ? '' : ` ("${via}")`}.`,
    };
  }
  if (change.kind === 'type' && rule.unlessTo?.includes(change.to) === true) {
    return { verdict: 'unknown', why: `No rule says what Salesforce does here for the type ${change.to}.` };
  }
  return { verdict: rule.verdict, why: rule.why };
}

/** The strongest of judgements, in the order of `VERDICTS`. The first of equal ones wins. */
export function strongest(judgements: readonly Judgement[]): Judgement | undefined {
  let best: Judgement | undefined;
  for (const one of judgements) {
    if (best === undefined || VERDICTS.indexOf(one.verdict) < VERDICTS.indexOf(best.verdict)) best = one;
  }
  return best;
}

/**
 * What the second commit does to a result, or to what it holds, about what the change takes away (decision records
 * 0123 and 0153):
 *
 * - `still`: it may still name it, so its references to it are judged by the rules.
 * - `no-more`: the second commit changes it so that it no longer names it.
 * - `by-name`: in the second commit it names, by the same name, a member of the class that takes the place of the
 *   removed one: a method of the name, a constructor, or a variable or a property of the name.
 * - `cannot-tell`: whether it still names it cannot be told.
 */
export type Naming = 'still' | 'no-more' | 'by-name' | 'cannot-tell';

/**
 * What the second commit does to the results of an answer about the changes between two commits, besides the change
 * it is judged on (decision record 0123).
 */
export interface SecondCommit {
  /** Whether the second commit takes the result away as well: the first commit holds it, and the second does not. */
  readonly removes: (key: ComponentKey) => boolean;
  /** What the second commit does to the result about what the change takes away (`Naming`). */
  readonly naming: (key: ComponentKey) => Naming;
}

/** A result that the second commit takes away as well: it goes with the change, and Salesforce deletes the two. */
const REMOVED_AS_WELL: Judgement = { verdict: 'reached', why: 'The second commit removes it as well.' };

/** What a result is, by what the second commit does to it, where that is not `still` (decision record 0153). */
const SECOND_COMMIT: Readonly<Record<Exclude<Naming, 'still'>, Judgement>> = {
  'no-more': {
    verdict: 'reached',
    why: 'The second commit changes it so that it no longer names what the change takes away.',
  },
  'by-name': {
    verdict: 'reached',
    why: 'The second commit names a member of the same name in the place of what the change takes away.',
  },
  'cannot-tell': {
    verdict: 'unknown',
    why: 'Whether the second commit still names what the change takes away cannot be told.',
  },
};

/** A result found through one that the second commit takes away as well, which the answer about that one judges. */
const BEHIND_REMOVED: Judgement = {
  verdict: 'reached',
  why: 'The second commit removes what it refers to as well, and the answer about that removal judges it.',
};

/**
 * The verdict of a component that is found through another one, which a reference of the kind `kind` names in the way
 * `via`: a component nearer to the change, with the verdict `nearer`. The reference of the result names that component,
 * so the sentence does not.
 *
 * - Where Salesforce refuses the change because of the nearer one, the change is not made, so this one is `reached`.
 * - Where the nearer one still works, so does this one: `reached`.
 * - Where the nearer one breaks, this one breaks where it runs it (`calls`), and where its markup holds it as a tag
 *   (decision record 0236): what it shows holds the part that fails. Otherwise no rule says.
 * - Where no rule says for the nearer one, none says for this one.
 * - Where the change set takes the nearer one away as well, this one is `reached`: the answer about that removal
 *   judges it.
 */
export function judgeChain(nearer: Judgement, kind: Reference['kind'], via: string | null = null): Judgement {
  if (nearer === REMOVED_AS_WELL) return BEHIND_REMOVED;
  switch (nearer.verdict) {
    case 'refused':
      return { verdict: 'reached', why: 'Salesforce refuses the change because of what this refers to.' };
    case 'reached':
      return { verdict: 'reached', why: 'What it refers to still works.' };
    case 'breaks':
      if (kind === 'calls') return { verdict: 'breaks', why: 'What it runs breaks.' };
      return via === 'tag'
        ? { verdict: 'breaks', why: 'Its markup holds a component that breaks.' }
        : { verdict: 'unknown', why: 'What it refers to breaks, and no rule says what that does to it.' };
    case 'unknown':
      return { verdict: 'unknown', why: 'No rule says what the change does to what it refers to.' };
  }
}

/** A result of an answer, as the verdicts need it. */
interface Judged {
  readonly key: ComponentKey;
  readonly depth: number;
  readonly reference: Way & { readonly from: ComponentKey };
}

/** A way by which the walk found a result: a reference of it to a component of the level before or of the start. */
interface Way {
  readonly to: ComponentKey;
  readonly kind: Reference['kind'];
  /** How the reference names it (`attrs.via`). */
  readonly via?: string | null;
}

/**
 * What the walk starts from besides the component a change takes away and what it contains: the flow of an element,
 * which runs it, and the constructors of the class of an initialiser, or the class, which run it. Salesforce saves
 * them without what the change takes away, so what refers to them is judged as behind a component that still works.
 */
const RUNS_IT: Judgement = {
  verdict: 'reached',
  why: 'It runs what the change takes away, and Salesforce saves it without that.',
};

/** Unknown, where nothing says how a result refers to what the change takes away. */
const NOTHING_SAYS: Judgement = {
  verdict: 'unknown',
  why: 'Nothing says how it refers to what the change takes away.',
};

/**
 * The places where a key can stand below another one: before each `#` and each `/` of it. A member, an element, an
 * inner class and a part of a bundle stand there below what holds them.
 */
function holdersOf(key: ComponentKey): string[] {
  const holders: string[] = [];
  for (let at = 0; at < key.length; at += 1) {
    if (key[at] === '#' || key[at] === '/') holders.push(key.slice(0, at));
  }
  return holders;
}

/**
 * The verdict of each result of an answer about what refers to a component, on a change of it (decision record 0122).
 * `direct` holds the references of each component to what the change takes away, by the component they start from.
 * `brought` names what the walk starts from besides that (`RUNS_IT`). `ways` holds, by the key of a result, every way
 * by which its level found it, and without it a result is judged by the way it is found by. The results are in the
 * order of the walk: by depth.
 *
 * A result gets the strongest of: the verdicts of its references to what the change takes away, by the rules; for each
 * way, the verdict behind the component it leads to (`judgeChain`); and the verdicts of the results it holds that are
 * found at its depth or nearer, such as the members of a class, and of the part it is listed with.
 *
 * `second` says what the second commit of an answer between two commits does to a result besides the change: a
 * result it takes away as well is `reached` whatever else, and the references of one that the second commit no longer
 * lets name what the change takes away are not judged by the rules, but by what it does (`SECOND_COMMIT`).
 */
export function judgeResults(
  change: ImpactChange,
  results: readonly Judged[],
  direct: ReadonlyMap<ComponentKey, readonly Pick<Reference, 'from' | 'toType' | 'attrs'>[]>,
  around: {
    readonly brought?: readonly ComponentKey[];
    readonly ways?: ReadonlyMap<ComponentKey, readonly Way[]>;
    readonly second?: SecondCommit;
  } = {},
): Map<ComponentKey, Judgement> {
  const judged = new Map<ComponentKey, Judgement>();
  const brought = new Set(around.brought ?? []);
  /** The strongest verdict of the results judged so far, by each key they stand below. */
  const below = new Map<string, Judgement>();
  const judge = (key: ComponentKey, judgement: Judgement): void => {
    judged.set(key, judgement);
    for (const holder of holdersOf(key)) {
      const before = below.get(holder);
      below.set(holder, before === undefined ? judgement : (strongest([before, judgement]) ?? judgement));
    }
  };
  // What a result holds is judged before it: the longer key first, and a result found by a reference of its own before
  // a class, a flow or a constructor listed with a part.
  const order = (a: Judged, b: Judged): number => b.key.length - a.key.length;
  let at = 0;
  while (at < results.length) {
    const depth = results[at]?.depth ?? 0;
    let end = at;
    while (end < results.length && results[end]?.depth === depth) end += 1;
    const level = results.slice(at, end);
    const own = level.filter((result) => result.reference.from === result.key).sort(order);
    const listed = level.filter((result) => result.reference.from !== result.key).sort(order);
    for (const result of [...own, ...listed]) {
      if (around.second?.removes(result.key) === true) {
        judge(result.key, REMOVED_AS_WELL);
        continue;
      }
      const isOwn = result.reference.from === result.key;
      const ways = around.ways?.get(result.key) ?? (isOwn ? [result.reference] : []);
      const part = isOwn ? undefined : judged.get(result.reference.from);
      const references = direct.get(result.key) ?? [];
      const naming = references.length > 0 ? (around.second?.naming(result.key) ?? 'still') : 'still';
      const verdicts = [
        ...(naming === 'still'
          ? references.map((reference) => judgeReference(change, reference))
          : [SECOND_COMMIT[naming]]),
        ...ways.flatMap((way) => {
          const nearer = judged.get(way.to) ?? (brought.has(way.to) ? RUNS_IT : undefined);
          return nearer === undefined ? [] : [judgeChain(nearer, way.kind, way.via)];
        }),
        ...(part === undefined ? [] : [part]),
        ...[below.get(result.key)].filter((one) => one !== undefined),
      ];
      judge(result.key, strongest(verdicts) ?? NOTHING_SAYS);
    }
    at = end;
  }
  return judged;
}
