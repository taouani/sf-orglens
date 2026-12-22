/**
 * A step of the live-org workflow: measures which dates of change the listing of the test org moves when a component
 * changes, for decision records 0106, 0174 and 0176 (work package 2 of Phase 4, and steps 2 and 3 of the faster
 * refresh of record 0150).
 *
 * A refresh of a snapshot retrieves what the org lists with another date of change than before, and trusts the date
 * only for the types where the test org shows that it moves (record 0106). Nothing in the test org changes otherwise,
 * so this step changes components of the fixture project there and puts them back:
 *
 * 1. It lists the org as a snapshot does (`takeInventory`).
 * 2. It deploys the components of `CHANGES` changed, and lists the org again.
 * 3. It deploys them as the repository holds them, and lists the org a third time.
 *
 * `CHANGES` holds one component of each type of the project that a refresh could take over, but for the types named
 * below, and two fields. The five of record 0106 are a class, a field of a custom object, a field of a standard object, a validation rule and a
 * Lightning web component. Record 0174 adds one of each other such type the project holds: a trigger, a Visualforce
 * page and component, an Aura component, an application, a label, a record of custom metadata, a custom permission,
 * an email template and its folder, an external and a named credential, a Lightning page, a global value set, a quick
 * action, a report type, a field update of workflow rules, and a profile, whose date step 3 of record 0150 needs.
 * Record 0176 adds the other three types that give access, for step 3: a permission set and a muting permission set,
 * which the group of the project holds, and the group. Code gets a comment, and metadata a changed description, label
 * or name. Four types are parts of the file of another, whose date a refresh goes by as well: the two fields, the
 * validation rule, the label and the field update. The project holds types with no such component: a tab, whose only
 * text is its motif, of which the values the org takes are not written down here; flows, since every deploy of a flow
 * leaves a version of it in the org; a page layout, which the project holds since decision record 0228 and whose date
 * was not measured, so that a refresh retrieves every layout; and the other parts of an object and of a file of
 * workflow rules, rules, alerts, tasks and outbound messages, which come with it. The step "refresh" sends the changes
 * but the permission sets and the group (`REFRESH_CHANGES`): a change of a set that a group holds makes Salesforce
 * calculate the group again.
 *
 * What is sent: each component with the other files that are its own, as they are, for each object a file that holds
 * only its changed parts, and the files of the labels and of the workflow rules of `Invoice_Line__c` whole. The
 * Salesforce library writes the object's own elements into the file of a custom object as well, which a change made
 * in Setup does not send. They are left out, so that the date of the object can move only with its parts. The
 * manifest names the components of `CHANGES`, and the file of labels and the file of workflow rules with the other
 * parts it holds, which `alsoSent` names. It names the folder of the email templates as a template, as the Metadata
 * API has it (`namedAs`).
 *
 * Both deploys run no test, all or nothing, as the deploy of the fixture project does, and each may take 10 minutes.
 * The step has 40 in the workflow: nothing is sent once 15 have passed, and the listing after the change is stopped
 * once 25 have passed, so that the files are sent back in time. The second deploy is sent whatever became of the
 * first. If the step stops in between, the next deploy of the fixture project puts the files back.
 *
 * A deploy measures the date of a component where both listings around it hold the component, the org did not refuse
 * to list its type, and each listing gives it a date. The date moved where the two dates differ, whatever Salesforce
 * says of the component, and did not otherwise, unless Salesforce says that the deploy left the component as it was:
 * then the deploy does not show whether it moves. The date moves where it moved with both deploys, and does not where
 * it did not move with one of them. A component that both listings hold without a date has none. Otherwise it is not
 * known. The org gives standard objects the first instant of 1970 as their date, which counts as none.
 *
 * What is printed follows the rule of `public-log.ts`: of the listing, for each type where something moved, how many
 * components the org lists, how many have a date of change, and how many dates moved; of a component of the fixture
 * project or a component whose file holds a changed part, its name, what Salesforce said of it, and whether its date
 * moved. No date is printed, and no name of another component.
 *
 * The step fails when the org cannot be listed, does not list the changed components or refuses to list their types
 * or that of objects, a deploy fails, or the date of a changed component is not known. It ends with a warning where the
 * date of one did not move with a deploy that changed it, and where Salesforce says that a deploy left one as it was,
 * which another run would show again. A component the org lists without a date is a result, and no warning.
 *
 *   node --no-warnings packages/engine/test/live/measure-dates.ts
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { takeInventory, type Inventory } from '../../src/sources/inventory.ts';
import { loadSourceLibrary } from '../../src/sources/library.ts';
import { metadataApi, MetadataRequestError, type MetadataApi } from '../../src/sources/metadata-api.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import { byCodeUnit } from '../../src/sources/tree.ts';
import {
  changedOnce,
  codeOf,
  deploy,
  failureLinesOf,
  fixtureWords,
  type DeployMessage,
  type Known,
} from './deploy-fixture.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, FIXTURE_DIR, FIXTURE_PROJECT, fixtureComponents, loginEnvironment, SOURCE } from './test-org.ts';

/** At most this many names are printed of one list. */
const SHOWN = 40;
/** How long one of the two deploys may take. The changed components take seconds; the step has 40 minutes. */
const DEPLOY_MS = 10 * 60_000;
/** Nothing is sent once this much time has passed since the start of the step. */
const SEND_UNTIL_MS = 15 * 60_000;
/** The listing after the change is stopped once this much time has passed, so that the files are sent back in time. */
const LIST_UNTIL_MS = 25 * 60_000;
/** The date the org gives standard objects, which says nothing of a change. */
const NO_DATE = /^1970-01-01T00:00:00(?:\.0+)?Z$/;

/** What a changed file says of itself. */
const NOTE =
  'Changed by the step "dates" or "refresh" of the live-org workflow, which sends the file back as the repository holds it.';

/**
 * A changed component: its type and name, the path of its changed file below `main/default`, the path of that file
 * in the zip file of the deploy, why it is one, its change, and a text that only the changed file holds.
 */
interface Change {
  readonly type: string;
  readonly fullName: string;
  readonly path: string;
  readonly sentAs: string;
  readonly why: string;
  readonly what: string;
  readonly change: (text: string) => string;
  readonly marker: string;
  /** What else the manifest names with it, as `Type:FullName`: the component of its file and the other parts in it. */
  readonly alsoSent?: readonly string[];
  /** How the manifest names it, as `Type:FullName`, where the listing names it otherwise, as it does a folder. */
  readonly namedAs?: string;
}

const APPENDED = `// ${NOTE}`;
const appended = (text: string): string => `${text}${text.endsWith('\n') ? '' : '\n'}${APPENDED}\n`;
const MARKUP = `<!-- ${NOTE} -->`;

/** Code: a comment line at its end. */
const coded = (type: string, fullName: string, path: string, why: string): Change => ({
  type,
  fullName,
  path,
  sentAs: path,
  why,
  what: 'a comment line is added at its end',
  change: appended,
  marker: APPENDED,
});

/** Markup of Visualforce: a comment before the end tag of its first element. */
const marked = (type: string, fullName: string, path: string, tag: string, why: string): Change => ({
  type,
  fullName,
  path,
  sentAs: path,
  why,
  what: `a comment is added before \`</${tag}>\``,
  change: (text) => changedOnce(text, `</${tag}>`, `    ${MARKUP}\n</${tag}>`, fullName),
  marker: MARKUP,
});

/**
 * Metadata: the text of one element changed, the description where it has one. ` (changed)` is added at its end, or
 * before the full stop of an error message.
 */
const retold = (
  one: Pick<Change, 'type' | 'fullName' | 'path' | 'sentAs' | 'why' | 'alsoSent' | 'namedAs'>,
  element: string,
  from: string,
): Change => {
  const to = `<${element}>${from.replace(/(?=\.?$)/, ' (changed)')}</${element}>`;
  const words = element.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
  return {
    ...one,
    what: `its ${words} is changed`,
    change: (text) => changedOnce(text, `<${element}>${from}</${element}>`, to, one.fullName),
    marker: to,
  };
};

export const CHANGES: readonly Change[] = [
  coded('ApexClass', 'InvoiceService', 'classes/InvoiceService.cls', 'code, a component of its own'),
  retold(
    {
      type: 'CustomField',
      fullName: 'Invoice__c.Amount__c',
      path: 'objects/Invoice__c/fields/Amount__c.field-meta.xml',
      sentAs: 'objects/Invoice__c.object',
      why: 'a field of a custom object',
    },
    'label',
    'Amount',
  ),
  retold(
    {
      type: 'CustomField',
      fullName: 'Account.Credit_Limit__c',
      path: 'objects/Account/fields/Credit_Limit__c.field-meta.xml',
      sentAs: 'objects/Account.object',
      why: 'a field of a standard object',
    },
    'label',
    'Credit Limit',
  ),
  retold(
    {
      type: 'ValidationRule',
      fullName: 'Invoice__c.Paid_Requires_Paid_Date',
      path: 'objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml',
      sentAs: 'objects/Invoice__c.object',
      why: 'a part of an object that is not a field',
    },
    'errorMessage',
    'A paid invoice needs a paid date.',
  ),
  coded(
    'LightningComponentBundle',
    'invoiceBadge',
    'lwc/invoiceBadge/invoiceBadge.js',
    'one file of a bundle of several files',
  ),
  coded('ApexTrigger', 'InvoiceLineTrigger', 'triggers/InvoiceLineTrigger.trigger', 'code of a trigger'),
  marked('ApexPage', 'InvoiceList', 'pages/InvoiceList.page', 'apex:page', 'the markup of a Visualforce page'),
  marked(
    'ApexComponent',
    'InvoiceLinesTable',
    'components/InvoiceLinesTable.component',
    'apex:component',
    'the markup of a Visualforce component',
  ),
  {
    type: 'AuraDefinitionBundle',
    fullName: 'invoiceNudge',
    path: 'aura/invoiceNudge/invoiceNudgeController.js',
    sentAs: 'aura/invoiceNudge/invoiceNudgeController.js',
    why: 'the controller of an Aura component, one file of its bundle',
    what: 'a comment line is added before the end of its object',
    // Inside the object that the file is: Aura reads the file as one expression.
    change: (text) => changedOnce(text, '\n})\n', `\n    ${APPENDED}\n})\n`, 'invoiceNudge'),
    marker: APPENDED,
  },
  retold(
    {
      type: 'CustomApplication',
      fullName: 'Billing',
      path: 'applications/Billing.app-meta.xml',
      sentAs: 'applications/Billing.app',
      why: 'an application',
    },
    'description',
    'Invoices and their lines.',
  ),
  retold(
    {
      type: 'CustomLabel',
      fullName: 'Overdue_Notice',
      path: 'labels/CustomLabels.labels-meta.xml',
      sentAs: 'labels/CustomLabels.labels',
      why: 'a label, a part of the file of the labels',
      alsoSent: ['CustomLabels:CustomLabels'],
    },
    'shortDescription',
    'Overdue Notice',
  ),
  retold(
    {
      type: 'CustomMetadata',
      fullName: 'Billing_Rule.Default',
      path: 'customMetadata/Billing_Rule.Default.md-meta.xml',
      sentAs: 'customMetadata/Billing_Rule.Default.md',
      why: 'a record of a custom metadata type',
    },
    'label',
    'Default',
  ),
  retold(
    {
      type: 'CustomPermission',
      fullName: 'Approve_Large_Invoices',
      path: 'customPermissions/Approve_Large_Invoices.customPermission-meta.xml',
      sentAs: 'customPermissions/Approve_Large_Invoices.customPermission',
      why: 'a custom permission',
    },
    'description',
    'May save an invoice above the limit of the billing rule.',
  ),
  {
    type: 'EmailTemplate',
    fullName: 'Billing/Invoice_Overdue',
    path: 'email/Billing/Invoice_Overdue.email',
    sentAs: 'email/Billing/Invoice_Overdue.email',
    why: 'the text of an email template in a folder',
    what: 'a line is added at the end of its text',
    change: (text) => `${text}${text.endsWith('\n') ? '' : '\n'}${NOTE}\n`,
    marker: NOTE,
  },
  retold(
    {
      type: 'EmailFolder',
      fullName: 'Billing',
      path: 'email/Billing.emailFolder-meta.xml',
      sentAs: 'email/Billing-meta.xml',
      why: 'a folder of email templates',
      namedAs: 'EmailTemplate:Billing',
    },
    'name',
    'Billing',
  ),
  retold(
    {
      type: 'ExternalCredential',
      fullName: 'Billing_Gateway_Auth',
      path: 'externalCredentials/Billing_Gateway_Auth.externalCredential-meta.xml',
      sentAs: 'externalCredentials/Billing_Gateway_Auth.externalCredential',
      why: 'an external credential',
    },
    'description',
    'How the billing gateway is signed in to. Fixture credential of the OrgLens tests, with no secret.',
  ),
  retold(
    {
      type: 'FlexiPage',
      fullName: 'Invoice_Record_Page',
      path: 'flexipages/Invoice_Record_Page.flexipage-meta.xml',
      sentAs: 'flexipages/Invoice_Record_Page.flexipage',
      why: 'a Lightning page',
    },
    'description',
    'The page of the records of an invoice. Fixture page of the OrgLens tests.',
  ),
  retold(
    {
      type: 'GlobalValueSet',
      fullName: 'Billing_Region',
      path: 'globalValueSets/Billing_Region.globalValueSet-meta.xml',
      sentAs: 'globalValueSets/Billing_Region.globalValueSet',
      why: 'a global value set',
    },
    'description',
    'The regions of billing. Two fields share these values.',
  ),
  retold(
    {
      type: 'NamedCredential',
      fullName: 'Billing_Gateway',
      path: 'namedCredentials/Billing_Gateway.namedCredential-meta.xml',
      sentAs: 'namedCredentials/Billing_Gateway.namedCredential',
      why: 'a named credential',
    },
    'description',
    'The billing gateway that invoices are sent to. Fixture credential of the OrgLens tests, on a domain that is reserved for examples.',
  ),
  retold(
    {
      type: 'QuickAction',
      fullName: 'Invoice__c.New_Line',
      path: 'quickActions/Invoice__c.New_Line.quickAction-meta.xml',
      sentAs: 'quickActions/Invoice__c.New_Line.quickAction',
      why: 'a quick action of an object',
    },
    'description',
    'Adds a line to the invoice, at the amount of the invoice.',
  ),
  retold(
    {
      type: 'ReportType',
      fullName: 'Invoices_with_Lines',
      path: 'reportTypes/Invoices_with_Lines.reportType-meta.xml',
      sentAs: 'reportTypes/Invoices_with_Lines.reportType',
      why: 'a report type',
    },
    'description',
    'Invoices, with their lines where they have any.',
  ),
  retold(
    {
      type: 'WorkflowFieldUpdate',
      fullName: 'Invoice_Line__c.Stamp_Tax_Code_Of_Invoice',
      path: 'workflows/Invoice_Line__c.workflow-meta.xml',
      sentAs: 'workflows/Invoice_Line__c.workflow',
      why: 'a field update, a part of a file of workflow rules',
      alsoSent: ['Workflow:Invoice_Line__c', 'WorkflowRule:Invoice_Line__c.Stamp_When_Billed'],
    },
    'description',
    'Writes a field of the invoice the line belongs to. The formula is about the line.',
  ),
  retold(
    {
      type: 'Profile',
      fullName: 'Billing_Clerk',
      path: 'profiles/Billing_Clerk.profile-meta.xml',
      sentAs: 'profiles/Billing_Clerk.profile',
      why: 'a profile, which gives access',
    },
    'description',
    'Enters invoices of the standard record type. Sees no credit note.',
  ),
  retold(
    {
      type: 'PermissionSet',
      fullName: 'Invoice_Manager',
      path: 'permissionsets/Invoice_Manager.permissionset-meta.xml',
      sentAs: 'permissionsets/Invoice_Manager.permissionset',
      why: 'a permission set that a group holds',
    },
    'description',
    'Everything on invoices and their lines. Grants no access to Unused_Field__c.',
  ),
  retold(
    {
      type: 'MutingPermissionSet',
      fullName: 'Invoice_No_Create',
      path: 'mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml',
      sentAs: 'mutingpermissionsets/Invoice_No_Create.mutingpermissionset',
      why: 'a muting permission set that a group holds',
    },
    'label',
    'Invoice No Create',
  ),
  retold(
    {
      type: 'PermissionSetGroup',
      fullName: 'Billing_Team',
      path: 'permissionsetgroups/Billing_Team.permissionsetgroup-meta.xml',
      sentAs: 'permissionsetgroups/Billing_Team.permissionsetgroup',
      why: 'the permission set group that holds them',
    },
    'description',
    'Manages and reads invoices, and creates none: Invoice_No_Create mutes it.',
  ),
];

/**
 * The types of `CHANGES` that a permission set group holds, or that is the group. A change of one of them makes
 * Salesforce calculate the group again (decision record 0176), so the step "refresh" does not send them.
 */
const OF_GROUPS: readonly string[] = ['MutingPermissionSet', 'PermissionSet', 'PermissionSetGroup'];

/** The changed components that the step "refresh" sends: those of `CHANGES` but the permission sets and their group. */
export const REFRESH_CHANGES: readonly Change[] = CHANGES.filter((one) => !OF_GROUPS.includes(one.type));

/** A component whose file holds a changed part, whose date is watched as well, and what it is. */
interface Parent {
  readonly type: string;
  readonly fullName: string;
  readonly what: string;
}

const PARENTS: readonly Parent[] = [
  { type: 'CustomObject', fullName: 'Invoice__c', what: 'the object of a changed part' },
  { type: 'CustomObject', fullName: 'Account', what: 'the object of a changed part' },
  { type: 'Workflow', fullName: 'Invoice_Line__c', what: 'the workflow rules of an object, of a changed field update' },
  { type: 'CustomLabels', fullName: 'CustomLabels', what: 'the labels of the org, of a changed label' },
];

/** The objects of the changed parts, of which only those parts are sent. */
const OBJECTS: readonly string[] = PARENTS.filter((one) => one.type === 'CustomObject').map((one) => one.fullName);

const idOf = (type: string, fullName: string): string => `${type}:${fullName}`;
const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const listed = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);
const minutes = (ms: number): string => plural(Math.round(ms / 60_000), 'minute', 'minutes');
const flag = (value: unknown): boolean => value === true || value === 'true';

/** What the manifest of each of the two deploys of these changes names, as `Type:FullName`, sorted. */
export const sentOf = (changes: readonly Change[]): readonly string[] =>
  [...new Set(changes.flatMap((one) => [one.namedAs ?? idOf(one.type, one.fullName), ...(one.alsoSent ?? [])]))].sort(
    byCodeUnit,
  );

/** What the manifest of each of the two deploys of the step names, as `Type:FullName`, sorted. */
export const SENT: readonly string[] = sentOf(CHANGES);

/** The members a manifest names, as `Type:FullName`, sorted. */
export function membersOf(manifest: string): string[] {
  const members: string[] = [];
  for (const [, inner = ''] of manifest.matchAll(/<types>([^]*?)<\/types>/g)) {
    const type = /<name>([^<]*)<\/name>/.exec(inner)?.[1] ?? '';
    for (const [, name = ''] of inner.matchAll(/<members>([^<]*)<\/members>/g)) members.push(idOf(type, name));
  }
  return members.sort(byCodeUnit);
}

/**
 * The file of an object with only the given parts, its fields and validation rules. The Salesforce library writes
 * the object's own elements into it as well: each element of the root is a line or a block indented by four spaces,
 * and the root is the second line. Throws where the parts are not all there.
 */
export function partsOnly(text: string, parts: readonly string[]): string {
  const [head = '', root = ''] = text.split('\n');
  const kept = [...text.matchAll(/^ {4}<(fields|validationRules)>\n[^]*?\n {4}<\/\1>$/gm)].map(([block]) => block);
  const names = kept.map((block) => /<fullName>([^<]*)<\/fullName>/.exec(block)?.[1] ?? '').sort(byCodeUnit);
  if (!root.startsWith('<CustomObject ') || names.join('\n') !== [...parts].sort(byCodeUnit).join('\n')) {
    throw new Error('The file of an object does not hold its changed parts as expected.');
  }
  return [head, root, ...kept, '</CustomObject>', ''].join('\n');
}

/**
 * The two zip files: the components changed, and as the repository holds them. Both are made before the login, so
 * that a project that does not fit fails before anything is sent. In the first, the file of each component holds its
 * change, and in the second it does not.
 */
export async function changeZips(
  changes: readonly Change[] = CHANGES,
): Promise<{ changed: Buffer; back: Buffer; entries: Set<string> }> {
  const { ComponentSet, MetadataConverter } = await loadSourceLibrary();
  const project = JSON.parse(readFileSync(join(FIXTURE_PROJECT, 'sfdx-project.json'), 'utf8')) as {
    sourceApiVersion?: string;
  };
  const zipOf = async (dir: string, holdsChanges: boolean): Promise<{ zip: Buffer; entries: string[] }> => {
    const set = ComponentSet.fromSource({ fsPaths: changes.map((one) => join(dir, 'main/default', one.path)) });
    if (project.sourceApiVersion !== undefined) {
      set.apiVersion = project.sourceApiVersion;
      set.sourceApiVersion = project.sourceApiVersion;
    }
    const converted = await new MetadataConverter().convert(set, 'metadata', { type: 'zip' });
    if (converted.zipBuffer === undefined) throw new Error('The changed files could not be converted.');
    const archive = await JSZip.loadAsync(converted.zipBuffer);
    const named = membersOf((await archive.file('package.xml')?.async('string')) ?? '');
    if (named.join('\n') !== sentOf(changes).join('\n'))
      throw new Error('The manifest does not name the changed components.');
    for (const object of OBJECTS) {
      const path = `objects/${object}.object`;
      const text = await archive.file(path)?.async('string');
      if (text === undefined) throw new Error('The file of an object is missing.');
      const parts = changes.filter((one) => one.sentAs === path).map((one) => one.fullName.slice(object.length + 1));
      archive.file(path, partsOnly(text, parts));
    }
    for (const one of changes) {
      const text = await archive.file(one.sentAs)?.async('string');
      if (text?.includes(one.marker) !== holdsChanges) {
        throw new Error(`The zip file does not hold ${one.sentAs} as expected.`);
      }
    }
    const zip = await archive.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return { zip, entries: Object.keys(archive.files) };
  };
  const back = await zipOf(FIXTURE_DIR, false);
  const copy = mkdtempSync(join(tmpdir(), 'orglens-dates-'));
  try {
    cpSync(FIXTURE_DIR, copy, { recursive: true });
    for (const one of changes) {
      const file = join(copy, 'main/default', one.path);
      writeFileSync(file, one.change(readFileSync(file, 'utf8')));
    }
    const changed = await zipOf(copy, true);
    return { changed: changed.zip, back: back.zip, entries: new Set([...changed.entries, ...back.entries]) };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/**
 * A listing of the org: each component, as `Type:FullName`, with its id and its date of change, and the types the
 * org refused to list. A date of 1970 is no date.
 */
export interface Listing {
  readonly items: ReadonlyMap<
    string,
    { readonly type: string; readonly id: string | null; readonly at: string | null }
  >;
  readonly refused: ReadonlySet<string>;
}

const listingOf = (inventory: Inventory): Listing => ({
  items: new Map(
    inventory.items.map((item) => [
      idOf(item.type, item.fullName),
      {
        type: item.type,
        id: item.id,
        at: item.lastModifiedAt === null || NO_DATE.test(item.lastModifiedAt) ? null : item.lastModifiedAt,
      },
    ]),
  ),
  refused: new Set(inventory.types.filter((type) => type.listing === 'failed').map((type) => type.type)),
});

/** What moved of one type between two listings. A type the org refused to list in one of them is not compared. */
interface TypeMoves {
  listed: number;
  dated: number;
  moved: number;
  newId: number;
  added: number;
  gone: number;
  readonly refused: boolean;
}

/** What moved between two listings, per type, and the components whose date moved. */
export interface Moves {
  readonly types: ReadonlyMap<string, Readonly<TypeMoves>>;
  /** The components whose date moved, as `Type:FullName`, sorted. */
  readonly moved: readonly string[];
}

export function movesOf(before: Listing, after: Listing): Moves {
  const types = new Map<string, TypeMoves>();
  const row = (type: string): TypeMoves => {
    let found = types.get(type);
    if (found === undefined) {
      const refused = before.refused.has(type) || after.refused.has(type);
      found = { listed: 0, dated: 0, moved: 0, newId: 0, added: 0, gone: 0, refused };
      types.set(type, found);
    }
    return found;
  };
  for (const type of [...before.refused, ...after.refused]) row(type);
  const moved: string[] = [];
  for (const [id, now] of after.items) {
    const counts = row(now.type);
    if (counts.refused) continue;
    counts.listed += 1;
    if (now.at !== null) counts.dated += 1;
    const then = before.items.get(id);
    if (then === undefined) {
      counts.added += 1;
      continue;
    }
    if (then.at !== now.at) {
      counts.moved += 1;
      moved.push(id);
    }
    if (then.id !== now.id) counts.newId += 1;
  }
  for (const [id, then] of before.items) {
    const counts = row(then.type);
    if (!counts.refused && !after.items.has(id)) counts.gone += 1;
  }
  return { types, moved: moved.sort(byCodeUnit) };
}

/** Lines of a table: the columns are as wide as their widest cell. */
function table(rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = [];
  for (const row of rows) row.forEach((cell, index) => (widths[index] = Math.max(widths[index] ?? 0, cell.length)));
  return rows.map((row) =>
    row
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join('  ')
      .trimEnd(),
  );
}

/**
 * The lines about what moved between two listings: a row for each type where something moved or that was not
 * compared. `isNamed` says which components may be named: those of the fixture project and the objects of its parts.
 */
export function moveLines(log: PublicLog, title: string, moves: Moves, isNamed: (id: string) => boolean): string[] {
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const kept = [...moves.types]
    .filter(([, counts]) => counts.refused || counts.moved + counts.newId + counts.added + counts.gone > 0)
    .sort(([a], [b]) => byCodeUnit(a, b));
  if (kept.length === 0) return [`${title}: no date moved, and no component is new or gone.`];
  const rows = kept.map(([type, counts]) =>
    counts.refused
      ? [shown(type), 'refused', '-', '-', '-', '-', '-', '-']
      : [
          shown(type),
          String(counts.listed),
          String(counts.dated),
          String(counts.moved),
          String(moves.moved.filter((id) => id.startsWith(`${type}:`) && isNamed(id)).length),
          String(counts.newId),
          String(counts.added),
          String(counts.gone),
        ],
  );
  const refused = kept.filter(([, counts]) => counts.refused).map(([type]) => shown(type));
  const ours = moves.moved.filter(isNamed);
  const others = moves.moved.length - ours.length;
  const named = ours.slice(0, SHOWN).map((id) => id.replace(':', ' '));
  if (ours.length > SHOWN) named.push(`${String(ours.length - SHOWN)} more`);
  return [
    `${title}: ${plural(moves.moved.length, 'date', 'dates')} moved.`,
    ...table([['TYPE', 'LISTED', 'DATED', 'MOVED', 'NAMED', 'NEW ID', 'NEW', 'GONE'], ...rows]),
    ...(refused.length === 0
      ? []
      : [`Not compared, since the org refused to list them in one of the two listings: ${listed(refused)}.`]),
    ...(ours.length === 0
      ? []
      : [`Components of the fixture project and its objects whose date moved: ${listed(named)}.`]),
    ...(others === 0 ? [] : [`Other components whose date moved: ${String(others)}. Their names are not shown.`]),
  ];
}

/**
 * Lists the org as a snapshot does. `undefined` where it could not, which is said as a failure of the step. With
 * `until`, a time on the clock, the listing is not started after it, and is stopped at it.
 */
async function listOrg(
  log: PublicLog,
  api: MetadataApi,
  when: string,
  counter: { requests: number },
  until?: { at: number; passed: number },
): Promise<Listing | undefined> {
  const late = (): void => {
    log.fail([
      `Not listed ${when}: ${minutes(until?.passed ?? 0)} have passed since the start of the step, and the files have to be sent back within its time limit.`,
    ]);
  };
  if (until !== undefined && Date.now() >= until.at) {
    late();
    return undefined;
  }
  const started = Date.now();
  // Closing the connections makes the request under way fail, and the listing end.
  const state = { stopped: false };
  const timer =
    until === undefined
      ? undefined
      : setTimeout(() => {
          state.stopped = true;
          void api.close().catch(() => undefined);
        }, until.at - started);
  let inventory: Inventory;
  try {
    inventory = await takeInventory(api);
  } catch (error) {
    if (state.stopped) late();
    else {
      const code = error instanceof MetadataRequestError ? log.code(error.code) : codeOf(log, error);
      log.fail([`The org could not be listed ${when} (${code ?? 'NO_CODE'}).`]);
    }
    return undefined;
  } finally {
    clearTimeout(timer);
  }
  if (state.stopped) {
    late();
    return undefined;
  }
  counter.requests += inventory.requests;
  const listing = listingOf(inventory);
  const refused = [...listing.refused].sort(byCodeUnit).map((type) => log.name(type) ?? '(a type that is not shown)');
  const dated = [...listing.items.values()].filter((one) => one.at !== null).length;
  log.say(
    `Listed ${when} in ${seconds(Date.now() - started)} s: ${plural(listing.items.size, 'component', 'components')} of ${plural(inventory.types.length, 'type', 'types')}, ${String(dated)} with a date of change.` +
      (refused.length === 0 ? '' : ` The org refused to list ${listed(refused)}.`),
  );
  return listing;
}

/** What Salesforce says of a component in its answer to a deploy. */
type Said = 'changed' | 'unchanged' | 'unnamed';

function saidOf(successes: readonly DeployMessage[], ids: readonly string[]): Said {
  const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
  const found = successes.filter((one) => ids.includes(idOf(textOf(one.componentType), textOf(one.fullName))));
  if (found.length === 0) return 'unnamed';
  return found.some((one) => flag(one.changed) || flag(one.created)) ? 'changed' : 'unchanged';
}

function saidWords(first: Said, second: Said): string {
  const one = (said: Said, which: string): string =>
    said === 'unnamed'
      ? `does not name it for ${which}`
      : `says ${which} ${said === 'changed' ? 'changed it' : 'left it as it was'}`;
  if (first === second) {
    return first === 'unnamed'
      ? 'Salesforce does not name it for either deploy.'
      : `Salesforce says each deploy ${first === 'changed' ? 'changed it' : 'left it as it was'}.`;
  }
  return `Salesforce ${one(first, 'the first deploy')}, and ${one(second, 'the second')}.`;
}

/** What one deploy shows of the date of a component. */
type Measure = 'moved' | 'stayed' | 'missing' | 'refused' | 'unlisted' | 'unchanged' | 'undated';

const REASONS: Readonly<Record<Exclude<Measure, 'moved' | 'stayed'>, string>> = {
  missing: 'the org was not listed then',
  refused: 'the org refused to list its type',
  unlisted: 'a listing does not hold it',
  unchanged: 'Salesforce says the deploy left it as it was',
  undated: 'the org gives it no date of change',
};

/** What a deploy shows of the date of a component, from the listings before and after it. */
function measureOf(
  before: Listing | undefined,
  after: Listing | undefined,
  type: string,
  fullName: string,
  said: Said,
): Measure {
  if (before === undefined || after === undefined) return 'missing';
  if (before.refused.has(type) || after.refused.has(type)) return 'refused';
  const then = before.items.get(idOf(type, fullName));
  const now = after.items.get(idOf(type, fullName));
  if (then === undefined || now === undefined) return 'unlisted';
  if (then.at === null || now.at === null) return 'undated';
  // A date that moved is a result whatever Salesforce says. One that did not says nothing where the deploy, as
  // Salesforce says, left the component as it was.
  if (then.at !== now.at) return 'moved';
  return said === 'unchanged' ? 'unchanged' : 'stayed';
}

function datesWords(withChange: Measure, withBack: Measure): string {
  const one = (measure: Measure, deploy: string): string =>
    measure === 'moved'
      ? `moved with ${deploy}`
      : measure === 'stayed'
        ? `did not move with ${deploy}`
        : `is not known for ${deploy}, since ${REASONS[measure]}`;
  if (withChange === withBack && withChange !== 'moved' && withChange !== 'stayed') {
    return `its date is not known for either deploy, since ${REASONS[withChange]}`;
  }
  return `its date ${one(withChange, 'the change')}, and ${one(withBack, 'the files sent back')}`;
}

/**
 * Whether the date moves with a change: with both deploys, not with one of them, not known, not shown since
 * Salesforce says that a deploy left the component as it was, or never there. A date that did not move with a deploy
 * that changed the component says the most, and one that moved with both the least.
 */
type Verdict = 'stays' | 'unknown' | 'unchanged' | 'undated' | 'moves';

const RANK: readonly Verdict[] = ['stays', 'unknown', 'unchanged', 'undated', 'moves'];

const verdictOf = (withChange: Measure, withBack: Measure): Verdict => {
  const both = [withChange, withBack];
  if (both.includes('stayed')) return 'stays';
  if (both.every((one) => one === 'moved')) return 'moves';
  if (both.every((one) => one === 'undated')) return 'undated';
  return both.every((one) => one === 'moved' || one === 'unchanged') ? 'unchanged' : 'unknown';
};

/** Of two verdicts on components of one type, the one that says the most. */
const firstOf = (a: Verdict, b: Verdict): Verdict => (RANK.indexOf(a) <= RANK.indexOf(b) ? a : b);

/** Where the listings of the step stand. */
interface Measured {
  readonly before: Listing;
  readonly afterChange: Listing | undefined;
  readonly afterBack: Listing | undefined;
  readonly first: readonly DeployMessage[];
  readonly second: readonly DeployMessage[];
}

/** The lines on the changed components and the components of their files, the summary, and what is not known. */
function verdictLines(
  log: PublicLog,
  measured: Measured,
): { lines: string[]; stays: string[]; unknown: string[]; unchanged: string[] } {
  const { before, afterChange, afterBack, first, second } = measured;
  const lines: string[] = [];
  const stays: string[] = [];
  const unknown: string[] = [];
  const unchanged: string[] = [];
  const byType = new Map<string, Verdict>();
  const about = (type: string, fullName: string, said: boolean, namedAs?: string): [Measure, Measure, string] => {
    // What Salesforce says of a folder is looked for under both of its names.
    const ids = [idOf(type, fullName), ...(namedAs === undefined ? [] : [namedAs])];
    const saidFirst = saidOf(first, ids);
    const saidSecond = saidOf(second, ids);
    const withChange = measureOf(before, afterChange, type, fullName, said ? saidFirst : 'unnamed');
    const withBack = measureOf(afterChange, afterBack, type, fullName, said ? saidSecond : 'unnamed');
    return [withChange, withBack, `${datesWords(withChange, withBack)}. ${saidWords(saidFirst, saidSecond)}`];
  };
  for (const one of CHANGES) {
    const [withChange, withBack, words] = about(one.type, one.fullName, true, one.namedAs);
    lines.push(`${one.type} ${one.fullName} (${one.why}): ${words}`);
    const verdict = verdictOf(withChange, withBack);
    if (verdict === 'stays') stays.push(`${one.type} ${one.fullName}`);
    if (verdict === 'unknown') unknown.push(`${one.type} ${one.fullName}`);
    if (verdict === 'unchanged') unchanged.push(`${one.type} ${one.fullName}`);
    const was = byType.get(one.type);
    byType.set(one.type, was === undefined ? verdict : firstOf(was, verdict));
  }
  // What Salesforce says of such a component is shown; its date is compared whatever it says.
  for (const parent of PARENTS) {
    lines.push(`${parent.type} ${parent.fullName}, ${parent.what}: ${about(parent.type, parent.fullName, false)[2]}`);
  }
  const of = (verdict: Verdict): string[] =>
    [...byType]
      .filter(([, one]) => one === verdict)
      .map(([type]) => type)
      .sort(byCodeUnit);
  const parts = [
    ...(of('moves').length === 0 ? [] : [`the date moved with both deploys for ${listed(of('moves'))}`]),
    ...(of('stays').length === 0
      ? []
      : [`the date did not move with a deploy that changed it for ${listed(of('stays'))}`]),
    ...(of('undated').length === 0 ? [] : [`the org gives no date of change for ${listed(of('undated'))}`]),
    ...(of('unchanged').length === 0
      ? []
      : [`Salesforce says a deploy left the component as it was for ${listed(of('unchanged'))}`]),
    ...(of('unknown').length === 0 ? [] : [`the date is not known for ${listed(of('unknown'))}`]),
  ];
  lines.push('', `Of the types of the changed components: ${parts.join('; ')}.`);
  return { lines, stays, unknown, unchanged };
}

export async function measureDates(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    pollMs?: number;
    deployMs?: number;
    sendUntilMs?: number;
    listUntilMs?: number;
  } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;
  const started = Date.now();
  let zips: Awaited<ReturnType<typeof changeZips>>;
  try {
    zips = await changeZips();
  } catch {
    log.fail(['The changed files could not be made from the fixture project. Nothing was sent.']);
    return;
  }
  const { changed, back, entries } = zips;
  const fixture = new Set(fixtureComponents().map((one) => idOf(one.type, one.fullName)));
  const parents = new Set(PARENTS.map((parent) => idOf(parent.type, parent.fullName)));
  const isNamed = (id: string): boolean => (fixture.has(id) || parents.has(id)) && log.clean(id);
  const known: Known = {
    fixture,
    entries,
    words: fixtureWords(),
    counted: `Components sent: ${String(SENT.length)}. `,
  };

  let session: OrgSession;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was sent, because the login to the test org failed', error));
    return;
  }
  log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  let api: MetadataApi;
  try {
    api = await metadataApi(session.connection, session.apiVersion);
  } catch (error) {
    log.fail([`The Metadata API could not be asked (${codeOf(log, error) ?? 'NO_CODE'}). Nothing was sent.`]);
    return;
  }
  const counter = { requests: 0 };
  try {
    log.say(
      'Which dates of change the listing of the test org moves when a component changes (decision records 0106, 0174 and 0176)',
    );
    for (const one of CHANGES) {
      log.say(`- ${one.type} ${one.fullName} (${one.path}), ${one.why}: ${one.what}.`);
    }

    const before = await listOrg(log, api, 'before the change', counter);
    if (before === undefined) return;
    // The types of the changed components and the objects, as before record 0174. Where the org refuses to list the
    // type of another component of `PARENTS`, only its line is not known.
    const types = [...new Set([...CHANGES.map((one) => one.type), 'CustomObject'])]
      .filter((type) => before.refused.has(type))
      .sort(byCodeUnit);
    if (types.length > 0) {
      log.fail([
        `The org refused to list ${listed(types)}, so the dates of the changed components cannot be compared. Nothing was sent.`,
      ]);
      return;
    }
    const absent = CHANGES.filter((one) => !before.items.has(idOf(one.type, one.fullName)));
    if (absent.length > 0) {
      log.fail([
        `The org does not list ${listed(absent.map((one) => `${one.type} ${one.fullName}`))}. Nothing was sent: deploy the fixture project first.`,
      ]);
      return;
    }
    const sendUntilMs = options.sendUntilMs ?? SEND_UNTIL_MS;
    if (Date.now() - started >= sendUntilMs) {
      log.fail([
        `Nothing was sent: ${minutes(sendUntilMs)} have passed since the start of the step, and the two deploys need the rest of its time limit.`,
      ]);
      return;
    }

    // The components changed. Whatever becomes of this deploy, the files are sent back after it.
    const limits = { ...options, deployMs: options.deployMs ?? DEPLOY_MS };
    const first = await deploy(log, session.connection.metadata, changed, 'the changed files', known, limits);
    if (first !== undefined) {
      if (first.succeeded) for (const line of first.lines) log.say(line);
      else log.fail([...first.lines, ...failureLinesOf(log, first.failures, known)]);
    }
    const madeFirst = first?.succeeded === true;
    const listUntilMs = options.listUntilMs ?? LIST_UNTIL_MS;
    const afterChange = madeFirst
      ? await listOrg(log, api, 'after the change', counter, { at: started + listUntilMs, passed: listUntilMs })
      : undefined;

    const second = await deploy(
      log,
      session.connection.metadata,
      back,
      'the files as the repository holds them',
      known,
      limits,
    );
    if (second?.succeeded !== true) {
      log.fail([
        ...(second === undefined ? [] : [...second.lines, ...failureLinesOf(log, second.failures, known)]),
        first?.succeeded === false
          ? 'The deploy of the changed files was refused as a whole, so the test org holds the files as the repository does.'
          : 'The test org may still hold the changed files. Deploy the fixture project again (the step "deploy").',
      ]);
      return;
    }
    for (const line of second.lines) log.say(line);
    if (afterChange === undefined) {
      log.say('The files are in the test org as the repository holds them. Nothing was measured.');
      return;
    }
    const afterBack = await listOrg(log, api, 'after the files were sent back', counter);

    // What moved, in the whole org and for the changed components.
    log.say('');
    const pairs: [string, Listing, Listing | undefined][] = [
      ['From the listing before to the one after the change', before, afterChange],
      ['From the listing after the change to the one after the files were sent back', afterChange, afterBack],
    ];
    for (const [title, from, to] of pairs) {
      if (to !== undefined) for (const line of moveLines(log, title, movesOf(from, to), isNamed)) log.say(line);
    }
    log.say('');
    const { lines, stays, unknown, unchanged } = verdictLines(log, {
      before,
      afterChange,
      afterBack,
      first: first?.successes ?? [],
      second: second.successes,
    });
    for (const line of lines) log.say(line);
    log.say(`Requests to the org: ${String(counter.requests)}. The step took ${seconds(Date.now() - started)} s.`);
    if (stays.length > 0) {
      log.say(
        `::warning::The date of ${listed(stays)} did not move with a deploy that changed ${stays.length === 1 ? 'it' : 'them'}. Record 0106 retrieves such a type every time.`,
      );
    }
    if (unchanged.length > 0) {
      log.say(
        `::warning::Salesforce says that a deploy left ${listed(unchanged)} as ${unchanged.length === 1 ? 'it was' : 'they were'}, so this run does not show whether ${unchanged.length === 1 ? 'its date moves' : 'their dates move'} with a change, and a refresh does not take such a type over. Run the step again where an earlier run stopped between its two deploys.`,
      );
    }
    if (unknown.length > 0) {
      log.fail([
        `The date of ${listed(unknown)} is not measured for both deploys, so this run does not say whether it moves with a change. Run the step again.`,
      ]);
    }
  } finally {
    // An error of the end of the connections is no result of the measurement.
    await api.close().catch(() => undefined);
  }
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    if (given.length > 0) {
      log.fail(['The tool that measures the dates of change takes no argument. Nothing was sent.']);
      return;
    }
    await measureDates(log);
  });
}
