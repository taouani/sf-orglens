/**
 * The step "process app" of the live-org workflow (`test/live/deploy-process-app.ts`, decision records 0246 and 0248):
 * the reference app of the process trial deployed to a scratch org of its own, the snapshot of that org, and the org
 * deleted, also after a failure. What Salesforce says of a deploy it refuses is shown word for word but for the words
 * that may not be. Then the finders and the scorer of the trial on that snapshot and on the app as Git holds it
 * (`test/live/process-runs.ts`). And the script that fetches the app as data from its branch
 * (`scripts/fetch-process-app.mjs`).
 *
 * The Dev Hub and the scratch org are two mock orgs on this machine, with stand-ins for the creation and the deletion of
 * a scratch org, as in the test of the step "codebases". The fixture project stands in for the app, and where the
 * finders run, the invented project of the trial for development: nothing here says what the app holds.
 */
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrgSession } from '../src/sources/org.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { seedCliLogin } from './helpers/cli-logins.ts';
import { createRepo, testGitEnvironment, type TestRepo } from './helpers/git-repo.ts';
import { metadataFromSource, soapFault, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import {
  DEFINITION_FILE,
  deployProcessApp,
  metadataWords,
  problemText,
  processAppOf,
  processAppStep,
} from './live/deploy-process-app.ts';
import { commandOf, longestMs, processInputs, startsAt } from './live/process-runs.ts';
import { everydayWords, maskedText, publicLog, type PublicLog } from './live/public-log.ts';
import type { ScratchOrgs } from './live/scratch-org.ts';

const HUB_ID = '00Dxx0000000002EAA';
const SCRATCH_ID = '00Dxx0000000003EAA';
const HUB_USER = 'hub.user@orglens-hub.example';
const CLIENT_ID = '3MVG9clientidofthedevhub';
/** The user the stand-in signs a scratch org up with, as the Dev Hub names one. */
const SCRATCH_USER = 'test-scratch@orglens-scratch.example';
const SCRATCH_SESSION = 'scratch-org-session';

/** A key pair made for the test. No key is ever kept in the repository. */
const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const dirs = tempDirs();
let hub: MockOrg;
let scratch: MockOrg;
let metadata: MockMetadata;

beforeAll(async () => {
  hub = await startMockOrg({ orgId: HUB_ID });
  scratch = await startMockOrg({ orgId: SCRATCH_ID });
});
afterAll(async () => {
  await hub.close();
  await scratch.close();
});
beforeEach(async () => {
  hub.key = { username: HUB_USER, clientId: CLIENT_ID, publicKey: pair.publicKey };
  metadata = await metadataFromSource(join(FIXTURES_DIR, 'billing-sfdx', 'force-app'));
  metadata.pollsBeforeDone = 0;
  scratch.metadata = metadata;
});
/** The variables of this process, which the step takes away before the finders run. */
const variables = { ...process.env };
afterEach(() => {
  for (const name of Object.keys(process.env)) {
    if (variables[name] === undefined) Reflect.deleteProperty(process.env, name);
  }
  Object.assign(process.env, variables);
  for (const org of [hub, scratch]) {
    org.requests.length = 0;
    org.sessions.clear();
    org.intercept = null;
  }
  dirs.cleanUp();
});

const collected = (): { log: PublicLog; text: () => string } => {
  const log = publicLog(() => undefined);
  return { log, text: () => log.lines.join('\n') };
};

const timeless = (text: string): string =>
  text.replace(/After \d+\.\d s/g, 'After N s').replace(/after \d+ seconds/g, 'after N seconds');

/** The fixture project in a folder of its own, as the app. */
function appFolder(): string {
  const folder = dirs.next();
  cpSync(join(FIXTURES_DIR, 'billing-sfdx'), folder, { recursive: true });
  return folder;
}

/** What the stand-ins of the Dev Hub were asked. */
interface Asked {
  readonly created: { definition: unknown; apiVersion: string | null; hub: string }[];
  readonly removed: string[];
}

/** Stand-ins for the Dev Hub, as in the test of the step "codebases". `failCreate` refuses the signup. */
function standIns(options: { failCreate?: boolean; failRemove?: boolean } = {}): { orgs: ScratchOrgs; asked: Asked } {
  const asked: Asked = { created: [], removed: [] };
  const orgs: ScratchOrgs = {
    create: async (session: OrgSession, definition, apiVersion, signedUp) => {
      asked.created.push({ definition, apiVersion, hub: session.orgId });
      if (options.failCreate === true) {
        throw Object.assign(new Error(`The signup of ${SCRATCH_USER} failed.`), { name: 'SignupRefused' });
      }
      signedUp(SCRATCH_USER);
      scratch.sessions.add(SCRATCH_SESSION);
      await seedCliLogin({
        username: SCRATCH_USER,
        orgId: SCRATCH_ID,
        instanceUrl: scratch.url,
        accessToken: SCRATCH_SESSION,
      });
      return SCRATCH_USER;
    },
    remove: (_session, username) => {
      asked.removed.push(username);
      return options.failRemove === true ? Promise.reject(new Error('not deleted')) : Promise.resolve('deleted');
    },
  };
  return { orgs, asked };
}

/** The variables the workflow gives the step, for the mock Dev Hub. */
const environment = (): Record<string, string | undefined> => ({
  ...process.env,
  ORGLENS_JWT_DEV_HUB_LOGIN_URL: hub.url,
  ORGLENS_JWT_DEV_HUB_USERNAME: HUB_USER,
  ORGLENS_JWT_DEV_HUB_CLIENT_ID: CLIENT_ID,
  ORGLENS_JWT_DEV_HUB_KEY: pair.privateKey,
});

const stepOptions = (orgs: ScratchOrgs) => ({
  env: environment(),
  tmp: dirs.next(),
  pollMs: 5,
  scratchOrgs: orgs,
});

/** Nothing of a login, of the two orgs or of their users. */
function expectNoSecret(output: string): void {
  for (const secret of [
    hub.url,
    scratch.url,
    '127.0.0.1',
    HUB_USER,
    'orglens-hub.example',
    SCRATCH_USER,
    'orglens-scratch.example',
    CLIENT_ID,
    HUB_ID.slice(0, 15),
    SCRATCH_ID.slice(0, 15),
    SCRATCH_SESSION,
    'PRIVATE KEY',
  ]) {
    expect(output).not.toContain(secret);
  }
}

describe('a text of which the words are masked that may not be printed', () => {
  const words = new Set(['invoice__c', 'amount__c', 'invoice', 'overdue', 'com', 'salesforce', 'my', 'scratch', 'dev']);
  const { log } = collected();
  log.forbid(SCRATCH_USER, 'https://invoice-overdue-dev.scratch.my.salesforce.com', SCRATCH_ID);

  it.each([
    // Everyday words, words of the list it is given, marks and short numbers stay, also in quotes.
    ["The field 'Amount__c' of Invoice__c is required.", "The field 'Amount__c' of Invoice__c is required.", 0],
    ['Value too large: 131072 (maximum 255)', 'Value too large: 131072 (maximum 255)', 0],
    // Any other word is masked where it stands, and the rest is kept.
    ["The field 'Secret_Plan__c' of Invoice__c is required.", "The field '…' of Invoice__c is required.", 1],
    ['Invoice__c.Secret_Plan__c.Amount__c is unknown', 'Invoice__c.….Amount__c is unknown', 1],
    ['Initech.SecretPlan is unknown', '… is unknown', 2],
    // "not" with the word before it, and the ending of a word that is shown.
    [
      "The invoice's field can't be deployed, it doesn't exist",
      "The invoice's field can't be deployed, it doesn't exist",
      0,
    ],
    ["Initech's field shouldn't exist", "… field shouldn't exist", 1],
    ["Initech's field needn't exist, isn’t it", "… field needn't exist, isn’t it", 1],
    // The name of a user, whatever its words are, also as an address writes it.
    [`The user ${SCRATCH_USER} is not valid.`, 'The user … is not valid.', 1],
    ['The user <invoice@overdue.com> is not valid.', 'The user <…> is not valid.', 1],
    ['The user invoice%40overdue is not valid.', 'The user … is not valid.', 1],
    // Whatever holds an @, also where nothing stands on one side of it and in the forms of other scripts.
    ['The user @invoice, or invoice@, or invoice.overdue@my is not valid.', 'The user …, or …, or … is not valid.', 3],
    ['The user invoice\uff20overdue or invoice\ufe6boverdue is not valid.', 'The user … or … is not valid.', 2],
    ['See https\uff1a\uff0f\uff0finvoice\uff0emy for invoice', '… … for invoice', 2],
    // The name of a host with an ending that is not known is masked by its words alone.
    ['The host invoice.overdue.example is not invoice.overdue.initech', 'The … … is not invoice.overdue.…', 3],
    // An id, in its two lengths, with a word before it, in groups, and one that is only a number.
    ['No record with id 005xx000001X8UzAAK or 005xx000001X8Uz', 'No record with id … or …', 2],
    ['No record with id=a0Bxx000001X8UzAAK', 'No record with id=…', 1],
    ['ErrorId: 1234567-12345 (1234567890)', '…: … (…)', 3],
    ['The request 0a1b2c3d-0a1b-4c3d-8e9f-0a1b2c3d4e5f failed', 'The request … failed', 1],
    [`The org ${SCRATCH_ID} is not available`, 'The org … is not available', 1],
    // The name of a host, though each of its words is of the list, with and without what stands around it.
    ['See https://invoice.my.salesforce.com/setup/invoice?id=5, or invoice.my.salesforce.com.', '… …, or ….', 3],
    ['The host overdue.my.salesforce.com:443/invoice is not available', 'The … … is not available', 2],
    ['The address 192.0.2.17 or 2001:db8:0:1::5 is unknown', 'The … … or … is unknown', 3],
    // A word that this log must not print, though its parts are of the list.
    ['The org invoice-overdue-dev is not available', 'The org … is not available', 1],
    // A word in another script, and a sign that is no word.
    ['The object Référence is unknown \u2014 100 %', 'The object … is unknown \u2014 100 %', 1],
    // The namespace of the Metadata API and the scheme of a component are the same in every org, and what is glued to
    // them is read as anywhere.
    [
      'field {http://soap.sforce.com/2006/04/metadata}amount__c, {http://soap.sforce.com/2006/04/metadata}secret',
      'field amount__c, …',
      1,
    ],
    ['component markup://my:invoice, markup://my:secret, apex://Invoice', 'component my:invoice, my:…, Invoice', 1],
    ['{http://soap.sforce.com/2006/04/metadata}invoice@overdue or markup://invoice.my.salesforce.com', '… or …', 2],
    ['{http://soap.sforce.example/2006/04/metadata}invoice', '{…', 1],
    // One line stays one line, and nothing in it is a command of GitHub Actions.
    ['The field\r\n\tis required', 'The field is required', 0],
    ['Invoice ##[error] is unknown', 'Invoice #[error] is unknown', 0],
  ])('shows of "%s" only what may be', (said, text, masked) => {
    expect(maskedText(log, said, words)).toMatchObject({ text, masked });
  });

  it('counts what it shows, so that a text without a word of the lists is known as one', () => {
    expect(maskedText(log, 'Initech SecretPlan', words)).toEqual({ text: '… …', masked: 2, shown: 0 });
    expect(maskedText(log, undefined, words)).toEqual({ text: '', masked: 0, shown: 0 });
    expect(maskedText(log, 'Invoice 7 Initech', words)).toEqual({ text: 'Invoice 7 …', masked: 1, shown: 2 });
  });
});

describe('a problem of a deploy of the app', () => {
  let words: Set<string>;
  beforeAll(async () => {
    words = await metadataWords();
    for (const word of ['invoice__c', 'amount__c', 'invoiceservice', 'settle', 'billing_clerk']) words.add(word);
  });
  const { log } = collected();
  log.forbid(SCRATCH_USER);

  it.each([
    // The words of a form that is known are shown, though the list of everyday words lacks some of them.
    ['Variable does not exist: Invoice__c.Amount__c', 'Variable does not exist: Invoice__c.Amount__c'],
    ['In field: assignedTo - no Queue named Billing_Clerk found', undefined],
    [
      'Method does not exist or incorrect signature: void settle(List<Invoice__c>) from the type InvoiceService',
      undefined,
    ],
    // At a name of a form a word that is of no list is masked, and the rest is kept.
    ['Variable does not exist: Secret_Plan__c', 'Variable does not exist: … (1 word masked)'],
    [
      'Method does not exist or incorrect signature: void settle(List<Secret_Plan__c>) from the type SecretPlan',
      'Method does not exist or incorrect signature: void settle(List<…>) from the type … (2 words masked)',
    ],
    [
      "No such column 'Secret_Plan__c' on entity 'Invoice__c'. If you are attempting to use a custom field, be sure to append the '__c' after the custom field name. Please reference your WSDL or the describe call for the appropriate names.",
      "No such column '…' on entity 'Invoice__c'. If you are attempting to use a custom field, be sure to append the '__c' after the custom field name. Please reference your WSDL or the describe call for the appropriate names. (1 word masked)",
    ],
    // The class another one cannot be compiled for, with its own problem.
    [
      'Dependent class is invalid and needs recompilation:\n Class InvoiceService : Variable does not exist: Amount__c',
      'Dependent class is invalid and needs recompilation: Class InvoiceService : Variable does not exist: Amount__c',
    ],
    [
      'Dependent class is invalid and needs recompilation: Class SecretPlan : Invalid type: Initech',
      'Dependent class is invalid and needs recompilation: Class … : Invalid type: … (2 words masked)',
    ],
    // Words of the metadata of Salesforce: a type, a standard object and a field of one.
    ['no ApexClass named InvoiceService found', undefined],
    ['The field OwnerId of ProcessInstanceWorkitem is not supported', undefined],
    // A text of no known form, with a user, an id and a host in it.
    [
      `The user ${SCRATCH_USER} (005xx000001X8UzAAK) does not exist at initech--dev.sandbox.my.salesforce.com, field Amount__c`,
      'The user … (…) does not exist at …, field Amount__c (3 words masked)',
    ],
    // Where nothing may be shown, that is said, and where Salesforce says nothing, that.
    ['Initech SecretPlan', '(not shown: 2 words, of which none may be)'],
    ['', '(Salesforce gave none)'],
    [undefined, '(Salesforce gave none)'],
  ])('is shown word for word but for the words that may not be: %s', (said, shown) => {
    expect(problemText(log, said, words)).toBe(shown ?? said);
  });

  it.each([
    // Flows.
    [
      'Element {http://soap.sforce.com/2006/04/metadata}processType invalid at this location in type Flow (57:12)',
      'Element processType invalid at this location in type Flow (57:12)',
    ],
    [
      'Element {http://soap.sforce.com/2006/04/metadata}label is duplicated at this location in type FlowRecordUpdate',
      'Element label is duplicated at this location in type FlowRecordUpdate',
    ],
    ['The filter logic references an undefined filter: 1 AND 2 AND 3.', undefined],
    [
      'field integrity exception: unknown (The formula expression is invalid: Field Amount__c does not exist. Check spelling.)',
      undefined,
    ],
    ['The element "settle" references "Invoice__c", which doesn\'t exist or isn\'t the right data type.', undefined],
    ['You can\'t activate this flow because the outcome "settle" doesn\'t have any conditions.', undefined],
    ["'settle' is not a valid value for the enum 'FlowComparisonOperator'", undefined],
    // Layouts.
    ['Fields in mini layout must be a subset of fields in detail section', undefined],
    ['Field Amount__c is not found in the detail section of the layout', undefined],
    ['Layout must contain an item for required layout field: Amount__c', undefined],
    ['Field:Amount__c must not be Readonly', undefined],
    // Permission sets and approval processes.
    ['You cannot deploy to a required field: Invoice__c.Amount__c', undefined],
    ['Permission Edit Invoice__c depends on permission(s): Read Account', undefined],
    ["The user license doesn't allow the permission: Modify All Invoice__c", undefined],
    [
      'You must specify the next automated approver when an approval step is assigned automatically using a user hierarchy field.',
      undefined,
    ],
    ['In field: template - no EmailTemplate named unfiled$public/Billing_Clerk found', undefined],
    // Lightning pages and components.
    ["We couldn't retrieve the design time component information for component c:settle.", undefined],
    ["Something went wrong. We couldn't retrieve or load the information on the field: Record.Amount__c.", undefined],
    [
      'No COMPONENT named markup://c:settle found : [markup://c:secretPlan]',
      'No COMPONENT named c:settle found : [c:…] (1 word masked)',
    ],
    // Queues, roles and sharing.
    ["The queue 'Billing_Clerk' does not support the object 'Invoice__c'", undefined],
    ['Cannot set sharingModel to ReadWrite on a CustomObject with a MasterDetail relationship field', undefined],
    ['In field: parentRole - no Role named Billing_Clerk found', undefined],
    // Fields, picklists and record types.
    ["Must specify either 'required' or 'deleteConstraint'", undefined],
    ['Picklist value: settle in picklist: Amount__c not found', undefined],
    ['bad value for restricted picklist field: settle', undefined],
    ['There is already a Child Relationship named settle on Account.', undefined],
    ['A business process is required for a record type on this entity.', undefined],
    [
      'duplicate value found: DeveloperName duplicates value on record with id: 0Rh000000000001',
      'duplicate value found: DeveloperName duplicates value on record with id: … (1 word masked)',
    ],
    ['invalid cross reference id', undefined],
    // Apex.
    ['Invalid loop variable type expected Invoice__c was Account', undefined],
    ['A non foreign key field cannot be referenced in a path expression: Amount__c', undefined],
    ['Constructor not defined: [InvoiceService].<Constructor>(String, List<Invoice__c>)', undefined],
    ['Class InvoiceService must be declared with sharing, without sharing or inherited sharing.', undefined],
    ['Compiled formula is too big to execute (5,432 characters). Maximum size is 5,000 characters', undefined],
    // What the file as a whole is wrong in.
    ['The element type "values" must be terminated by the matching end-tag "</values>".', undefined],
    [
      "An object 'InvoiceService' of type ApexClass was named in package.xml, but was not found in zipped directory",
      undefined,
    ],
  ])('keeps its meaning: %s', (said, shown) => {
    expect(problemText(log, said, words)).toBe(shown ?? said);
  });

  // More of them, written down from what is known of deploys and not recorded from an org, to see what each comes out
  // as. The words they showed to be missing are in the list of the step now, and so are the user permissions.
  it.each([
    // Flows.
    ["The version of the flow you're updating is active and can't be overwritten."],
    ["We can't find an action with the name and action type that you specified."],
    ['Because the "settle" element isn\'t connected to any other element, it never runs.'],
    ["Scheduled paths aren't supported when the flow is triggered before the record is saved."],
    ['The data type of the resource "settle" isn\'t compatible with the field Amount__c.'],
    // Layouts and Lightning pages.
    ['Invalid field:Amount__c in related list:Invoice__c.Account'],
    ['Cannot specify a related list more than once on a layout: Invoice__c.Account'],
    ["The component 'c:settle' isn't supported on this page type or form factor."],
    ["The region 'main' doesn't exist in the page template."],
    ['Each component instance on a Lightning page must have a unique identifier: settle'],
    // Access, approval processes, queues and roles.
    ['Unknown user permission: ViewRoles'],
    ["You can't edit tab settings for Invoice__c, as it's not a valid tab."],
    ["The approval process is active and its steps can't be reordered or removed."],
    ['An approval process must have at least one approval step before it can be activated.'],
    ['A queue must support at least one object.'],
    ["A role can't report to itself or to one of its subordinates."],
    ["The sharing rule can't share records with a public group that doesn't exist: Billing_Clerk"],
    // Fields, picklists and record types.
    ['Cannot have restricted picklists with more than 1,000 values.'],
    ['duplicate value found: <unknown> duplicates value on record with id: <unknown>'],
    ['Cannot change type due to existing data'],
    ['Cannot delete record type through API'],
    ['Must specify either cascade delete or restrict delete for required lookup foreign key'],
    ['Cannot update a field to a Lookup, MasterDetail, or Hierarchy from something else (44:13)'],
    ['Field Amount__c may not be used in this type of formula'],
    ["Incorrect parameter type for operator '+'. Expected Number, received Text"],
    ['Required field is missing: sharingModel'],
    ["Property 'settle' not valid in version 58.0"],
    ["The record type 'settle' can't be deactivated because it's the default record type of a profile."],
    ['Amount__c: value not of required type: settle'],
    // Apex and Lightning web components.
    ['Illegal assignment from List<Invoice__c> to List<Account>'],
    ['Comparison arguments must be compatible types: String, Integer'],
    ['Initial term of field expression must be a concrete SObject: List<Invoice__c>'],
    [
      "sObject type 'Invoice__c' is not supported. If you are attempting to use a custom object, be sure to append the '__c' after the entity name. Please reference your WSDL or the describe call for the appropriate names.",
    ],
    ['Average test coverage across all Apex Classes and Triggers is 0%, at least 75% test coverage is required.'],
    ['Invalid constructor syntax, name=value pairs can only be used for SObjects: InvoiceService'],
    ['Static method cannot be referenced from a non static context: void InvoiceService.settle()'],
    ['Incompatible types since an instance of Account is never an instance of Invoice__c'],
    ['Final members can only be assigned in their declaration, init blocks, or constructors: settle'],
    ['Schedulable class has jobs pending or in progress'],
    ['InvocableMethod methods do not support return type of Invoice__c'],
    ["Unable to find Apex action class referenced as 'InvoiceService'."],
    ['Invalid reference Invoice__c.Amount__c of type sobjectField in file settle.js'],
    // The file or the deploy as a whole.
    ['Error parsing file: Content is not allowed in prolog.'],
    ['Not in package.xml'],
    ["Entity of type 'ApexClass' named 'InvoiceService' cannot be found"],
  ])('comes out as it is: %s', (said) => {
    expect(problemText(log, said, words)).toBe(said);
  });

  it.each([
    // A name that no file of the app holds is masked, and the rest says what is wrong with it.
    [
      "Unknown type name 'Flwo' specified in package.xml",
      "Unknown type name '…' specified in package.xml (1 word masked)",
    ],
    [
      "Didn't understand relationship 'Invoices__r' in FROM part of query call.",
      "Didn't understand relationship '…' in FROM part of query call. (1 word masked)",
    ],
    ['Unknown function isblnk. Check spelling.', 'Unknown function …. Check spelling. (1 word masked)'],
    [
      'Cannot create a new component with the namespace: zeta. Only components in the same namespace as the organization can be created through the API',
      'Cannot create a new component with the namespace: …. Only components in the same namespace as the organization can be created through the API (1 word masked)',
    ],
    // An id, the name of a host and the name of a user, whatever they are made of.
    [
      'An unexpected error occurred. Please include this ErrorId if you contact support: 1463289453-84163 (1549127834)',
      'An unexpected error occurred. Please include this ErrorId if you contact support: … (…) (2 words masked)',
    ],
    [
      'The formula references fields across 16 relationships while only 15 are allowed. Please contact support at salesforce.com for more assistance.',
      'The formula references fields across 16 relationships while only 15 are allowed. Please contact support at … for more assistance. (1 word masked)',
    ],
    [
      'In field: integrationUser - no User named integration.user@billing-fixture.invalid found',
      'In field: integrationUser - no User named … found (1 word masked)',
    ],
    // An annotation of Apex and a decorator of a Lightning web component hold an @ as the name of a user does, and the
    // code of a problem of such a component is a word of no list.
    [
      'Only one parameter is supported on methods with @InvocableMethod annotation',
      'Only one parameter is supported on methods with … annotation (1 word masked)',
    ],
    [
      'LWC1093: @api get settle and @api set settle detected in class declaration. Only one of the two needs to be decorated with @api.',
      '…: … get settle and … set settle detected in class declaration. Only one of the two needs to be decorated with …. (4 words masked)',
    ],
  ])('loses only what the rules mask: %s', (said, shown) => {
    expect(problemText(log, said, words)).toBe(shown);
  });

  it('is shown in more words than a step of the test org shows', () => {
    // The list of this step is its own. The others keep the short one.
    expect(everydayWords('The filter logic references an undefined filter: 1 AND 2')).toBe(
      'The … references an undefined … AND …',
    );
  });

  it('says so where the words that may be shown make one that this log must not print', () => {
    const own = publicLog(() => undefined);
    own.forbid('field name');
    expect(problemText(own, 'The field name is required', words)).toBe(
      '(not shown: it holds a word of the settings of a login)',
    );
  });
});

describe('the folder of the app', () => {
  const written = (project: unknown): string => {
    const folder = dirs.next();
    mkdirSync(join(folder, 'force-app'), { recursive: true });
    writeFileSync(join(folder, 'sfdx-project.json'), typeof project === 'string' ? project : JSON.stringify(project));
    return folder;
  };
  const directories = [{ path: 'force-app' }];

  it('gives the package folders and the API version of its project file', () => {
    const folder = written({ packageDirectories: [{ path: './force-app/' }], sourceApiVersion: '66.0' });
    expect(processAppOf(folder)).toEqual({ folder, paths: ['force-app'], apiVersion: '66.0' });
    expect(processAppOf(written({ packageDirectories: directories }))).toMatchObject({ apiVersion: null });
  });

  it('is refused where it holds no app that can be sent as its files are', () => {
    expect(processAppOf(dirs.next())).toBe('The folder the tool was given holds no sfdx-project.json.');
    expect(processAppOf(written('{'))).toBe('The project file of the app is no JSON.');
    expect(processAppOf(written([]))).toBe('The project file of the app holds no object.');
    expect(processAppOf(written({}))).toBe('The project file of the app names no package folder.');
    for (const path of ['../elsewhere', '.', '', 'missing', 'sfdx-project.json']) {
      expect(processAppOf(written({ packageDirectories: [{ path }] }))).toBe(
        'A package folder of the project file of the app is not a folder in it.',
      );
    }
    // With replacements the library writes variables of the environment into the files, and the step holds a key in one.
    expect(
      processAppOf(written({ packageDirectories: directories, replacements: [], sourceBehaviorOptions: [] })),
    ).toBe(
      'The project file of the app has replacements and sourceBehaviorOptions, with which the files are not sent as they are.',
    );
  });

  it.each(['.forceignore', 'force-app/main/.forceignore'])('is refused where it holds %s', (path) => {
    const folder = written({ packageDirectories: directories });
    mkdirSync(join(folder, 'force-app', 'main'));
    writeFileSync(join(folder, path), '# nothing\n');
    expect(processAppOf(folder)).toBe(
      'The folder of the app holds a .forceignore, with which the Salesforce library leaves files out.',
    );
  });

  it('is refused where a folder above it holds a .forceignore, which the Salesforce library looks for up to the root', () => {
    const above = dirs.next();
    const folder = join(above, 'reference-sfdx');
    mkdirSync(join(folder, 'force-app'), { recursive: true });
    writeFileSync(join(folder, 'sfdx-project.json'), JSON.stringify({ packageDirectories: directories }));
    expect(processAppOf(folder)).toMatchObject({ paths: ['force-app'] });
    writeFileSync(join(above, '.forceignore'), '# nothing\n');
    expect(processAppOf(folder)).toBe(
      'A folder above the folder of the app holds a .forceignore, with which the Salesforce library leaves files out.',
    );
  });

  // Windows lets only an administrator make a link.
  it.skipIf(process.platform === 'win32')('is refused where it holds a link', () => {
    const folder = written({ packageDirectories: directories });
    symlinkSync('/etc/hostname', join(folder, 'force-app', 'linked.txt'));
    expect(processAppOf(folder)).toBe('The folder of the app holds a link. Only files and folders are sent.');
  });
});

describe('the step "process app"', () => {
  it('asks for a scratch org of the edition Developer in English, without sample data and features', () => {
    const file = fileURLToPath(new URL(`../../../${DEFINITION_FILE}`, import.meta.url));
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      orgName: 'OrgLens process trial',
      edition: 'Developer',
      // Without them the org takes those of the Dev Hub, and Salesforce words its problems in that language.
      country: 'US',
      language: 'en_US',
      hasSampleData: false,
      settings: { lightningExperienceSettings: { enableS1DesktopEnabled: true } },
    });
  });

  it('deploys the app to a scratch org, says whether its snapshot is complete, and deletes the org', async () => {
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    const options = stepOptions(orgs);
    await deployProcessApp(log, appFolder(), options);
    expect(log.failed, text()).toBe(false);
    const lines = timeless(text()).split('\n');
    expect(lines).toEqual([
      'The reference app: 177 components in 146 files of a zip file, API version 65.0.',
      'Not sent, as they are outside the package folders of the app: 1 file (sfdx-project.json).',
      'The definition of its scratch org, trial/process/scratch-def.json, asks for the edition Developer, 0 features and settings of 1 kind.',
      'After N s: logged in to the Dev Hub, with API version 66.0.',
      'After N s: the scratch org is created and logged in to, with API version 66.0.',
      'The deploy of the reference app ended as Succeeded after N seconds.',
      'Components of the reference app: 177. Salesforce counted 96, deployed 96 and found errors in 0.',
      'Of the components Salesforce accepted, 48 are new in the org, 48 were changed, and 0 were as they are.',
      'After N s: the reference app is in the scratch org. No Apex test was run, and no record was loaded.',
      expect.stringMatching(/^After N s: the scratch org lists \d+ components\. They are retrieved in \d+ chunks?\.$/),
      'After N s: the snapshot is analysed.',
      expect.stringMatching(/^After N s: the snapshot of the scratch org is complete\. It holds \d+ files\.$/),
      'Components of the reference app: 177. Listed by the scratch org: 177. Retrieved: 177.',
      'After N s: the scratch org is deleted.',
      'Salesforce took every file of the package folders of the app as it is.',
    ]);
    expectNoSecret(text());

    // One org, with the definition of this repository and not one of the app, and that one is deleted.
    expect(asked.created).toEqual([
      { definition: expect.objectContaining({ edition: 'Developer' }) as unknown, apiVersion: '65.0', hub: HUB_ID },
    ]);
    expect(asked.removed).toEqual([SCRATCH_USER]);
    expect(metadata.deploys).toHaveLength(1);
    expect(metadata.deploys[0]?.options).toEqual({
      rollbackOnError: 'true',
      singlePackage: 'true',
      testLevel: 'NoTestRun',
    });
    // The scratch org is asked for its API versions, for its metadata, and for the list and the descriptions of its
    // objects. No query is sent, not for the Dependency API either, and no record is written or read.
    const asks = new Set(
      scratch.requests.map(
        ({ method, path }) => `${method} ${path.replace(/\/v\d+\.\d/, '/vN').replace(/sobjects\/[^/]+/, 'sobjects/X')}`,
      ),
    );
    expect([...asks].sort()).toEqual([
      'GET /services/data',
      'GET /services/data/vN/',
      'GET /services/data/vN/sobjects',
      'GET /services/data/vN/sobjects/X/describe',
      'POST /services/Soap/m/66.0',
    ]);
    expect(readdirSync(options.tmp)).toEqual([]);
  });

  it('says of a snapshot that is not complete what was not read, and which components of the app it lacks', async () => {
    metadata.withheld.add('ApexClass:InvoiceService');
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), stepOptions(orgs));
    expect(log.failed, text()).toBe(false);
    expect(timeless(text())).toMatch(/After N s: the snapshot of the scratch org is not complete\./);
    expect(text()).toMatch(/\n- [A-Z_]+: 1 error of the reading, about ApexClass\./);
    expect(text()).toContain('- ApexClass InvoiceService: listed, not retrieved');
    expect(text()).toContain(
      '::warning::1 component of the reference app is not in the snapshot of the scratch org. The lines above name them.',
    );
    expect(text()).toContain(
      '::warning::The snapshot of the scratch org is not complete. The lines above say what was not read.',
    );
    expect(asked.removed).toEqual([SCRATCH_USER]);
  });

  it('names 20 components that the snapshot lacks, and how many more there are', async () => {
    const classes = readdirSync(join(FIXTURES_DIR, 'billing-sfdx/force-app/main/default/classes'))
      .filter((file) => file.endsWith('.cls'))
      .map((file) => file.slice(0, -'.cls'.length));
    for (const name of classes) metadata.withheld.add(`ApexClass:${name}`);
    const { orgs } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), stepOptions(orgs));
    const named = text()
      .split('\n')
      .filter((line) => line.endsWith(': listed, not retrieved'));
    expect(named).toHaveLength(20);
    expect(text()).toContain(`${named.at(-1) ?? ''}\n- and ${String(classes.length - 20)} more components.\n`);
  });

  it('shows every problem of a deploy Salesforce refuses, with what may be shown of its text, and deletes the org', async () => {
    metadata.deployProblems.push(
      {
        type: 'ApexClass',
        fullName: 'InvoiceService',
        fileName: 'classes/InvoiceService.cls',
        line: 3,
        column: 5,
        problem: 'Variable does not exist: Invoice__c.Secret_Plan__c',
      },
      {
        type: 'CustomField',
        fullName: 'Invoice__c.Secret_Plan__c',
        fileName: 'objects/Secret_Plan__c.object',
        problem: `The user ${SCRATCH_USER} may not read Amount__c at ${scratch.url} (${SCRATCH_ID})`,
      },
      // Words that no file of the app holds: of the list of this step, of the declarations of the Metadata API and of
      // the standard objects.
      {
        type: 'Flow',
        fullName: 'Invoice_Recalculate',
        fileName: 'flows/Invoice_Recalculate.flow',
        problem: "The subset of ProcessInstanceWorkitem isn't a FlowComparisonOperator",
      },
    );
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), stepOptions(orgs));
    expect(log.failed).toBe(true);
    const lines = timeless(text()).split('\n');
    const first = lines.indexOf('::error::The scratch org was created, and Salesforce refused the reference app.');
    expect(first, text()).toBeGreaterThan(-1);
    expect(lines.slice(first + 1)).toEqual([
      'The deploy of the reference app ended as Failed after N seconds.',
      'Components of the reference app: 177. Salesforce counted 96, deployed 0 and found errors in 3.',
      expect.stringMatching(/^3 problems of components\. .* … stands for a word that is masked: /),
      '1. ApexClass InvoiceService, file classes/InvoiceService.cls, line 3, column 5',
      '   Problem: Variable does not exist: Invoice__c.… (1 word masked)',
      '2. CustomField Invoice__c.… (1 word masked) (not a component of the reference app)',
      '   Problem: The user … may not read Amount__c at … (…) (3 words masked)',
      '3. Flow Invoice_Recalculate, file flows/Invoice_Recalculate.flow',
      "   Problem: The subset of ProcessInstanceWorkitem isn't a FlowComparisonOperator",
      'After N s: the scratch org is deleted.',
      'This run counts as one failed deploy of the app (decision record 0245, point 5).',
    ]);
    expect(asked.removed).toEqual([SCRATCH_USER]);
    expectNoSecret(text());
  });

  /** The answer of an org to the question how far a deploy is: that it ended with this. */
  const endsWith =
    (result: string): MockOrg['intercept'] =>
    (request) =>
      /<(?:\w+:)?checkDeployStatus[\s>]/.test(request.body)
        ? {
            status: 200,
            type: 'text/xml',
            body:
              '<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns="http://soap.sforce.com/2006/04/metadata"><soapenv:Body><checkDeployStatusResponse><result>' +
              `<checkOnly>false</checkOnly><done>true</done><id>0Afxx0000000001AAA</id><success>false</success>${result}` +
              '</result></checkDeployStatusResponse></soapenv:Body></soapenv:Envelope>',
          }
        : undefined;
  const failure = (kind: string): string =>
    `<details><componentFailures><componentType>ApexClass</componentType><fileName>classes/InvoiceService.cls</fileName><fullName>InvoiceService</fullName><problem>Unreachable statement</problem><problemType>${kind}</problemType></componentFailures></details>`;

  it('shows what Salesforce says of the deploy as a whole, where it names no component, and does not count it', async () => {
    scratch.intercept = endsWith(
      `<errorMessage>LIMIT_EXCEEDED: The org ${SCRATCH_ID} has too many files</errorMessage>` +
        '<errorStatusCode>LIMIT_EXCEEDED</errorStatusCode><status>Failed</status>',
    );
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text()).toContain(
      '::error::The scratch org was created, and the deploy of the reference app failed without a problem of a component.',
    );
    expect(text()).toContain('Code of Salesforce for the deploy as a whole: LIMIT_EXCEEDED');
    expect(text()).toContain(
      'What Salesforce says of the deploy as a whole: LIMIT_EXCEEDED: The org … has too many files (1 word masked)',
    );
    expect(text()).toContain('0 problems of components.');
    expect(text().split('\n').at(-1)).toBe(
      'Salesforce named no problem of a component, so this run does not count as a failed deploy of the app (decision record 0245, point 5).',
    );
    expect(asked.removed).toEqual([SCRATCH_USER]);
    expectNoSecret(text());
  });

  it.each([
    // A deploy that was cancelled, with and without a problem it had found by then.
    ['<status>Canceled</status>', 'the deploy of the reference app was cancelled', 'The deploy was cancelled, so'],
    [
      `<status>Canceled</status>${failure('Error')}`,
      'the deploy of the reference app was cancelled',
      'The deploy was cancelled, so',
    ],
    // A warning is no problem that refuses an app.
    [
      `<status>Failed</status>${failure('Warning')}`,
      'the deploy of the reference app failed without a problem of a component',
      'Salesforce named no problem of a component, so',
    ],
  ])('does not count a deploy that ended as %s', async (result, ended, last) => {
    scratch.intercept = endsWith(result);
    const { orgs } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text()).toContain(`::error::The scratch org was created, and ${ended}.`);
    expect(text().split('\n').at(-1)).toBe(
      `${last} this run does not count as a failed deploy of the app (decision record 0245, point 5).`,
    );
  });

  it('counts a deploy that failed with a problem of a component', async () => {
    scratch.intercept = endsWith(`<status>Failed</status>${failure('Error')}`);
    const { orgs } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), stepOptions(orgs));
    expect(text()).toContain('::error::The scratch org was created, and Salesforce refused the reference app.');
    expect(text().split('\n').at(-1)).toBe(
      'This run counts as one failed deploy of the app (decision record 0245, point 5).',
    );
  });

  it('sends nothing where the Salesforce library would leave a file of a package folder out, and names each', async () => {
    const folder = appFolder();
    const base = join(folder, 'force-app/main/default');
    // A class without its file of metadata, files the library knows no component for, and one component twice.
    rmSync(join(base, 'classes/InvoiceService.cls-meta.xml'));
    writeFileSync(join(base, 'classes/scrap ##[error].txt'), 'x');
    writeFileSync(join(base, 'objects/Invoice__c/fields/Amount__c.xml'), '<CustomField/>');
    writeFileSync(join(folder, 'force-app/package.xml'), '<Package xmlns="http://soap.sforce.com/2006/04/metadata"/>');
    mkdirSync(join(folder, 'force-app/addon/classes'), { recursive: true });
    for (const end of ['cls', 'cls-meta.xml']) {
      cpSync(
        join(base, `classes/InvoiceSelector.${end}`),
        join(folder, `force-app/addon/classes/InvoiceSelector.${end}`),
      );
    }
    // Labels are put together from several files, and an object from the files of several folders.
    writeFileSync(
      join(base, 'labels/Loose.labels-meta.xml'),
      '<CustomLabels xmlns="http://soap.sforce.com/2006/04/metadata"><labels><fullName>Invoice_Draft</fullName></labels></CustomLabels>',
    );
    mkdirSync(join(folder, 'force-app/addon/objects/Invoice__c/fields'), { recursive: true });
    writeFileSync(
      join(folder, 'force-app/addon/objects/Invoice__c/fields/Draft__c.field-meta.xml'),
      '<CustomField xmlns="http://soap.sforce.com/2006/04/metadata"><fullName>Draft__c</fullName></CustomField>',
    );
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await deployProcessApp(log, folder, stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text().split('\n')).toEqual([
      '::error::The reference app was not sent, because the Salesforce library would leave files of its package folders out.',
      '- not taken: force-app/main/default/classes/InvoiceService.cls',
      '- not taken: force-app/main/default/classes/scrap #[error].txt',
      '- not taken: force-app/main/default/objects/Invoice__c/fields/Amount__c.xml',
      '- not taken: force-app/package.xml',
      '- defined by several files, of which one is sent: ApexClass InvoiceSelector, by force-app/addon/classes/InvoiceSelector.cls-meta.xml and force-app/main/default/classes/InvoiceSelector.cls-meta.xml',
    ]);
    expect(asked.created).toEqual([]);
  });

  it('names no more than 20 files that would be left out, and the files outside the package folders', async () => {
    const folder = appFolder();
    for (let index = 0; index < 23; index += 1) writeFileSync(join(folder, `force-app/scrap${String(index)}.txt`), 'x');
    const { orgs } = standIns({ failCreate: true });
    const first = collected();
    await deployProcessApp(first.log, folder, stepOptions(orgs));
    expect(first.text().split('\n')).toHaveLength(22);
    expect(first.text().split('\n').at(-1)).toBe('- and 3 more of them');

    const other = appFolder();
    mkdirSync(join(other, 'leftover'));
    for (let index = 0; index < 21; index += 1) writeFileSync(join(other, `leftover/stray${String(index)}.csv`), 'x');
    const second = collected();
    await deployProcessApp(second.log, other, stepOptions(orgs));
    expect(second.text()).toMatch(
      /\nNot sent, as they are outside the package folders of the app: 22 files \(leftover\/stray0\.csv, .*, and 2 more files\)\.\n/,
    );
  });

  it('says which file cannot be converted, and nothing else of the message of the library', async () => {
    const failed = async (change: (base: string) => void): Promise<string[]> => {
      const folder = appFolder();
      change(join(folder, 'force-app/main/default'));
      const { orgs, asked } = standIns();
      const { log, text } = collected();
      await deployProcessApp(log, folder, stepOptions(orgs));
      expect(log.failed).toBe(true);
      expect(asked.created).toEqual([]);
      expect(text()).not.toContain(folder);
      return text().split('\n');
    };
    const what =
      '::error::The reference app was not sent, because its files could not be converted: an error that is not one of OrgLens';
    // A class of which the code is missing. Its name begins the one of its test class.
    expect(
      await failed((base) => {
        rmSync(join(base, 'classes/InvoiceService.cls'));
      }),
    ).toEqual([
      `${what} (ExpectedSourceFilesError). Its message is not shown here.`,
      'Its message names force-app/main/default/classes/InvoiceService.cls-meta.xml.',
    ]);
    // A file that is no XML, with the line where the library stopped.
    expect(
      await failed((base) => {
        writeFileSync(join(base, 'objects/Invoice__c/fields/Amount__c.field-meta.xml'), '<CustomField>\n<!-- ');
      }),
    ).toEqual([
      `${what} (LibraryError). Its message is not shown here.`,
      expect.stringMatching(
        /^Its message names force-app\/main\/default\/objects\/Invoice__c\/fields\/Amount__c\.field-meta\.xml, line \d+\.$/,
      ),
    ]);
  });

  it('tells a scratch org that was not created, and a deploy that did not start, from an app that was refused', async () => {
    const refused = standIns({ failCreate: true });
    const first = collected();
    await deployProcessApp(first.log, appFolder(), stepOptions(refused.orgs));
    expect(first.log.failed).toBe(true);
    expect(timeless(first.text()).split('\n').slice(4)).toEqual([
      '::error::The reference app was not deployed, because the scratch org was not created: an error that is not one of OrgLens (SignupRefused). Its message is not shown here.',
      'The Dev Hub named no user of a scratch org, so nothing was deleted. An org it creates all the same ends after 1 day.',
      'Nothing of the app was sent to an org, so this run does not count as a failed deploy of it (decision record 0245, point 5).',
    ]);
    expect(metadata.deploys).toHaveLength(0);
    expectNoSecret(first.text());

    scratch.intercept = (request) =>
      /<(?:\w+:)?deploy[\s>]/.test(request.body)
        ? soapFault('INSUFFICIENT_ACCESS', `the user ${SCRATCH_USER} may not deploy`)
        : undefined;
    const { orgs, asked } = standIns();
    const second = collected();
    await deployProcessApp(second.log, appFolder(), stepOptions(orgs));
    expect(second.log.failed).toBe(true);
    expect(timeless(second.text()).split('\n').slice(5)).toEqual([
      '::error::The deploy of the reference app could not be started (INSUFFICIENT_ACCESS). What the org or the library said is not shown here.',
      'After N s: the scratch org is deleted.',
      'The step saw no end of the deploy, so this run does not count as a failed deploy of the app (decision record 0245, point 5).',
    ]);
    expect(asked.removed).toEqual([SCRATCH_USER]);
    expectNoSecret(second.text());
  });

  it('stops waiting for a snapshot that takes too long, and fails where the org is not deleted', async () => {
    const { orgs } = standIns({ failRemove: true });
    const { log, text } = collected();
    await deployProcessApp(log, appFolder(), { ...stepOptions(orgs), snapshotMs: 1 });
    expect(log.failed).toBe(true);
    const lines = timeless(text()).split('\n');
    const late = lines.findIndex((line) =>
      line.startsWith('::error::The snapshot of the scratch org did not end within'),
    );
    expect(late, text()).toBeGreaterThan(-1);
    // The snapshot goes on until the org is gone, and says nothing more.
    expect(lines.slice(late)).toEqual([
      '::error::The snapshot of the scratch org did not end within 0 minutes. It was not waited for, so that the org is deleted before the step is stopped.',
      expect.stringMatching(/^::error::The scratch org was not deleted: /),
      expect.stringMatching(/^It ends after 1 day\./),
      'Salesforce took every file of the package folders of the app as it is.',
    ]);
    expectNoSecret(text());
  });

  it('sends nothing where the folder, the definition or a secret does not fit', async () => {
    const { orgs, asked } = standIns();
    const first = collected();
    await deployProcessApp(first.log, dirs.next(), stepOptions(orgs));
    expect(first.text()).toBe('::error::The folder the tool was given holds no sfdx-project.json. Nothing was sent.');

    const second = collected();
    await deployProcessApp(second.log, appFolder(), { ...stepOptions(orgs), definition: '[]' });
    expect(second.text()).toBe(
      '::error::The definition trial/process/scratch-def.json could not be read. Nothing was sent.',
    );

    const third = collected();
    const env = environment();
    delete env['ORGLENS_JWT_DEV_HUB_KEY'];
    await deployProcessApp(third.log, appFolder(), { ...stepOptions(orgs), env });
    expect(third.text()).toContain('Not set in the environment "live-org": ORGLENS_DEV_HUB_JWT_KEY.');
    expect(third.text().split('\n').at(-1)).toBe(
      'Nothing of the app was sent to an org, so this run does not count as a failed deploy of it (decision record 0245, point 5).',
    );

    const empty = dirs.next();
    mkdirSync(join(empty, 'force-app'), { recursive: true });
    writeFileSync(join(empty, 'sfdx-project.json'), JSON.stringify({ packageDirectories: [{ path: 'force-app' }] }));
    const fourth = collected();
    await deployProcessApp(fourth.log, empty, stepOptions(orgs));
    expect(fourth.log.failed).toBe(true);
    expect(fourth.text()).toContain('The package folders of the app hold no component. Nothing was sent.');
    expect(asked.created).toEqual([]);
    expect(hub.requests).toEqual([]);
  });
});

describe('the finders and the scorer of the trial, in the step "process app"', () => {
  const TRIAL = fileURLToPath(new URL('../../../trial/process', import.meta.url));
  const PROJECT = join(TRIAL, 'fixture/waiver-sfdx');
  const FLOWS = 'force-app/main/default/flows';
  const ASKS = 'Ask_For_A_Waiver';
  /** The limit of a test that makes the runs of a finder: about 15 processes of Node.js, one after the other. */
  const MANY_PROCESSES_MS = process.platform === 'win32' ? 180_000 : 90_000;
  const MANIFEST = [
    'version: 1',
    'project: waiver-sfdx',
    'workspace: ../../nowhere',
    'source: nothing',
    'key: ../keys/reference-app.yaml',
    'configuration:',
    '  - object: Waiver_Step__c',
    '    export: rows/Waiver_Step__c.csv',
    '  - object: Waiver_Rule__c',
    '    export: rows/Waiver_Rule__c.csv',
  ].join('\n');

  /** What the step before this one fetches, with the invented project of the trial in the place of the app. */
  const fetchedFolder = (manifest = MANIFEST): string => {
    const folder = dirs.next();
    cpSync(PROJECT, join(folder, 'reference-sfdx'), { recursive: true });
    rmSync(join(folder, 'reference-sfdx/exports'), { recursive: true });
    cpSync(join(PROJECT, 'exports'), join(folder, 'manifests/rows'), { recursive: true });
    mkdirSync(join(folder, 'manifests/rows/a-folder'));
    writeFileSync(join(folder, 'manifests/reference-app.yaml'), manifest);
    mkdirSync(join(folder, 'keys'));
    cpSync(join(TRIAL, 'fixture/keys/waiver-sfdx.yaml'), join(folder, 'keys/reference-app.yaml'));
    // A key of another project, which nothing reads: it is none.
    writeFileSync(join(folder, 'keys/another.yaml'), 'not a key: [');
    return folder;
  };

  /** What the scratch org hands out: the project, changed by `change`. */
  const scratchHolds = async (change: (folder: string) => void = () => undefined): Promise<void> => {
    const folder = dirs.next();
    cpSync(PROJECT, folder, { recursive: true });
    change(folder);
    metadata = await metadataFromSource(join(folder, 'force-app'));
    metadata.pollsBeforeDone = 0;
    scratch.metadata = metadata;
  };

  /** The lines after the one that says the org is deleted. */
  const afterTheOrg = (text: string): string[] => {
    const lines = timeless(text).split('\n');
    const deleted = lines.indexOf('After N s: the scratch org is deleted.');
    expect(deleted, text).toBeGreaterThan(-1);
    return lines.slice(deleted + 1);
  };

  /** What a run left in its folder, read while the step still works. */
  interface RunFolder {
    readonly report: { readonly processes: readonly { readonly tier: string }[] };
    readonly numbers: NumbersFile;
  }
  type Count = Readonly<Record<'count' | 'of', number>>;
  interface NumbersFile {
    readonly families: readonly string[];
    readonly listed: Readonly<Record<'processes' | 'variants' | 'housekeeping', number>>;
    readonly run: Readonly<Record<'seconds' | 'peakMiB' | 'components', number>>;
    readonly key: Readonly<Record<'mark1' | 'processesFound' | 'variantsFound', Count>> & {
      readonly byFamily: Readonly<Record<string, { readonly mark1: Count }>>;
      readonly outcomes: { readonly heldByFoundProcesses: Count; readonly inFields: number; readonly inWords: number };
    };
    readonly evidence: readonly { readonly tier: string; readonly count: number }[];
    readonly unknowns: Readonly<Record<string, number>>;
    readonly coverage: Readonly<Record<'activeFlows' | 'triggers' | 'callersOfApex', Count>>;
    readonly orgAgainstGit:
      | (Readonly<Record<'inBoth' | 'onlyHere' | 'onlyThere' | 'same', number>> & {
          readonly differingIn: Readonly<Record<string, number>>;
          readonly housekeeping: Readonly<Record<'inBoth' | 'onlyHere' | 'onlyThere', number>>;
        })
      | null;
  }

  /** The folders of the runs below the temporary folder of a step, by name: `scratch-org-flows-apex`. */
  const runFolders = (tmp: string): Map<string, RunFolder> => {
    const own = readdirSync(tmp).filter((name) => name.startsWith('orglens-process-runs-'));
    expect(own).toHaveLength(1);
    const folder = join(tmp, own[0] ?? '');
    return new Map(
      readdirSync(folder)
        .filter((name) => existsSync(join(folder, name, 'numbers.json')))
        .map((name) => {
          const json = (file: string): unknown => JSON.parse(readFileSync(join(folder, name, file), 'utf8'));
          return [name, { report: json('process-report.json'), numbers: json('numbers.json') } as RunFolder];
        }),
    );
  };

  /** A log that hands over the folders of the runs with its last line, before the step deletes them. */
  const collectedWithRuns = (tmp: string) => {
    let folders = new Map<string, RunFolder>();
    const log = publicLog((line) => {
      if (/^\d+ of \d+ runs are made/.test(line)) folders = runFolders(tmp);
    });
    return { log, text: () => log.lines.join('\n'), folders: () => folders };
  };

  /** The lines of a run as its folder has them. `ids` are the ids of the key that are found, those that are not, and others. */
  const linesOfRun = (
    which: string,
    { report, numbers }: RunFolder,
    [found, notFound, others]: readonly [string, string, number],
  ): string[] => {
    const { listed, run, key, families, evidence, unknowns, coverage } = numbers;
    const only = families.length === 1;
    const { heldByFoundProcesses, inFields, inWords } = key.outcomes;
    return [
      `The run of ${which}: ${some(listed.processes, 'process', 'processes')} listed with ${some(listed.variants, 'variant', 'variants')}, and ${some(listed.housekeeping, 'component', 'components')} as housekeeping. ` +
        `It took ${String(run.seconds)} s and ${String(run.peakMiB)} MiB, for ${String(run.components)} components of the snapshot.`,
      `- Mark 1 over the ${only ? 'family' : 'families'} ${list(families)}: ${share(key.mark1)}, ${countOf(key.processesFound)} processes and ${countOf(key.variantsFound)} variants of the key.`,
      ...(only
        ? []
        : [
            `- Mark 1 by family: ${list(
              families.map((family) => {
                const one = key.byFamily[family]?.mark1 ?? { count: -1, of: -1 };
                return `${family} ${one.of === 0 ? 'none in the key' : share(one)}`;
              }),
            )}.`,
          ]),
      `- Found of the key: ${found}. Not found: ${notFound}.${others === 0 ? '' : ` Of a family the run does not measure: ${String(others)}.`}`,
      `- Outcomes of the key with a field and a value: ${countOf(heldByFoundProcesses)} found for the processes that were found. For all processes the key has ${String(inFields)}, and ${String(inWords)} in words, which nothing here can find.`,
      `- Listed processes by tier: ${tally(report.processes.map(({ tier }) => [tier, 1]))}. Links of those that match the key, by tier: ${tally(evidence.map(({ tier, count }) => [tier, count]))}.`,
      `- Unknowns by kind: ${tally(Object.entries(unknowns))}.`,
      `- In a listed process: ${countOf(coverage.activeFlows)} active flows, ${countOf(coverage.triggers)} triggers, and ${countOf(coverage.callersOfApex)} components and pages that call Apex.`,
    ];
  };
  const countOf = ({ count, of }: Count): string => `${String(count)} of ${String(of)}`;
  const share = (one: Count): string => `${countOf(one)} (${String(Math.round((one.count / one.of) * 1_000) / 10)}%)`;
  const some = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
  const list = (texts: readonly string[]): string =>
    texts.length === 0 ? 'none' : texts.join(', ').replace(/, ([^,]*)$/, ' and $1');
  const tally = (words: readonly (readonly [string, number])[]): string => {
    const sums = new Map<string, number>();
    for (const [word, count] of words) sums.set(word, (sums.get(word) ?? 0) + count);
    const sorted = [...sums].sort(([one, first], [other, second]) => second - first || (one < other ? -1 : 1));
    return list(sorted.map(([word, count]) => `${String(count)} ${word}`));
  };
  /** The counts of a comparison as the folder of the run in the scratch org has them. */
  const linesOfComparison = (said: string, { numbers }: RunFolder): string[] => {
    const all = numbers.orgAgainstGit;
    if (all === null) return ['nothing is compared'];
    const words: Readonly<Record<string, string>> = { mainRecord: 'main record', orderOfSteps: 'order of the steps' };
    const parts = Object.entries(all.differingIn).filter(([, count]) => count > 0);
    const { inBoth, onlyHere, onlyThere, same, housekeeping } = all;
    return [
      `The scratch org against Git, ${said}: ${String(inBoth)} of ${String(inBoth + onlyHere)} processes of the scratch org are listed for Git too, and ${String(inBoth)} of ${String(inBoth + onlyThere)} of Git for the scratch org. ${some(same, 'of them is', 'of them are')} the same.`,
      `- What differs, by the number of processes: ${list(parts.map(([part, count]) => `${words[part] ?? part} in ${String(count)}`))}.`,
      `- Housekeeping: ${String(housekeeping.inBoth)} for both, ${String(housekeeping.onlyHere)} only for the scratch org, ${String(housekeeping.onlyThere)} only for Git.`,
    ];
  };

  /** What the org holds otherwise than the app: a flow more, and one that sets another value. */
  const otherwise = (folder: string): void => {
    cpSync(join(folder, FLOWS, `${ASKS}.flow-meta.xml`), join(folder, FLOWS, 'Waiver_Ask_Twin.flow-meta.xml'));
    const moves = join(folder, FLOWS, 'Waiver_Moves_On.flow-meta.xml');
    const text = readFileSync(moves, 'utf8');
    expect(text).toContain('Turned_Down');
    writeFileSync(moves, text.replaceAll('Turned_Down', 'Sent_Back'));
  };

  it.each([
    {
      finder: 'flows',
      manifest: MANIFEST,
      ids: ['P1 and P2', 'P3 and (an id that is not shown)', 0] as const,
      // The numbers that the folder of a run has are held as they are, and these against the key, read by hand.
      marks: [
        '- Mark 1 over the families approval, care and other: 6 of 8 (75%), 2 of 4 processes and 4 of 4 variants of the key.',
        '- Mark 1 by family: approval 5 of 5 (100%), care 1 of 3 (33.3%) and other none in the key.',
      ],
      outcomes: { org: '3 of 4', git: '4 of 4', all: '5, and 1 in words' },
      others: 'The rest',
      share: '6 of 8 (75%)',
      processes: [
        /^- Differs in .*\boutcomes\b.*: starts at Flow Ask_For_A_Waiver\.$/,
        // What the org holds and the app does not is counted, and named nowhere.
        /^- Only for the scratch org: starts at 1 component that is not of the app\.$/,
        /^- Only for Git: starts at Flow Waiver_Ask_Spare\.$/,
      ],
    },
    {
      finder: 'lifecycles',
      manifest: `${MANIFEST}\nfamilies: [approval]`,
      ids: ['P1', 'none', 3] as const,
      marks: [
        '- Mark 1 over the family approval: 5 of 5 (100%), 1 of 1 processes and 4 of 4 variants of the key.',
        '- Found of the key: P1. Not found: none. Of a family the run does not measure: 3.',
      ],
      // Another flow gives the state the value that the flow of the org no longer sets, so nothing is less than on Git.
      outcomes: { org: '2 of 2', git: '2 of 2', all: '2, and 0 in words' },
      others: 'All else',
      share: '5 of 5 (100%)',
      processes: [
        /^- Differs in starts, .*\boutcomes\b.*: starts at Flow Ask_For_A_Waiver and 1 component that is not of the app for the scratch org, and at Flow Ask_For_A_Waiver and Flow Waiver_Ask_Spare for Git\.$/,
      ],
    },
  ])(
    'runs the finder "$finder" on the scratch org and then on Git, with Apex and without it, once the org is deleted, and compares the two',
    async ({ finder, manifest, ids, marks, outcomes, others: rest, share: mark, processes }) => {
      await scratchHolds(otherwise);
      const fetched = fetchedFolder(manifest);
      // A flow of the app that the org did not hand out.
      const flows = join(fetched, 'reference-sfdx', FLOWS);
      cpSync(join(flows, `${ASKS}.flow-meta.xml`), join(flows, 'Waiver_Ask_Spare.flow-meta.xml'));
      // Two processes that nothing in the app is, one of them with outcomes and one with an id that says something.
      const key = join(fetched, 'keys/reference-app.yaml');
      const entry = (id: string, ends: string): string =>
        `  - { id: ${id}, family: care, name: none, source: read by hand, starts: [{ where: Waiver_Nowhere, kind: api }], main_record: Waiver__c, outcomes: [${ends}], variants: { count: 0 } }\n`;
      const ends =
        '{ name: held, proof: { object: Waiver__c, field: Waiver_Stage__c, value: Held } }, { name: told, proof: { words: a letter } }';
      writeFileSync(
        key,
        readFileSync(key, 'utf8').replace(
          'not_processes:',
          `${entry('P3', ends)}${entry('Waiver_Courtesy', '')}not_processes:`,
        ),
      );
      const { orgs, asked } = standIns();
      const options = stepOptions(orgs);
      const { log, text, folders } = collectedWithRuns(options.tmp);
      let before = '';
      await processAppStep(log, fetched, {
        ...options,
        finders: [finder],
        scratchOrgs: {
          ...orgs,
          remove: (session, username) => {
            before = text();
            return orgs.remove(session, username);
          },
        },
      });
      expect(log.failed, text()).toBe(false);
      expect(before).toContain('the snapshot of the scratch org is complete.');
      expect(before).not.toMatch(/finder|Git/);
      expect(asked.removed).toEqual([SCRATCH_USER]);

      const folderOf = (name: string): RunFolder => {
        const found = folders().get(name);
        if (found === undefined) throw new Error(`There is no run ${name}.`);
        return found;
      };
      const settings = [
        { said: `the finder "${finder}" with Apex`, name: `${finder}-apex` },
        { said: `the finder "${finder}" without Apex`, name: `${finder}-no-apex` },
      ];
      const onOrg = settings.map(({ said, name }) =>
        linesOfRun(`${said} on the scratch org`, folderOf(`scratch-org-${name}`), ids),
      );
      const onGit = settings.map(({ said, name }, index) => {
        const lines = linesOfRun(`${said} on Git`, folderOf(`repository-${name}`), ids);
        const others = lines.filter((line) => onOrg[index]?.includes(line) !== true);
        expect(others.length).toBeLessThan(lines.length);
        return [...others, `- ${rest} is as on the scratch org.`];
      });
      const compared = settings.map(({ said, name }) => linesOfComparison(said, folderOf(`scratch-org-${name}`)));
      expect(afterTheOrg(text())).toEqual([
        'Salesforce took every file of the package folders of the app as it is.',
        '4 runs of the finders follow: first those on the snapshot of the scratch org, then those on the app as Git holds it, each with what differs between the two. ' +
          'The marks of the trial count the runs with Apex, and those without it stand beside them. No run of this step is judged.',
        ...onOrg.flat(),
        'The snapshot of the reference app as Git holds it is complete. It holds 39 files.',
        ...(onGit[0] ?? []),
        ...(compared[0] ?? []),
        ...processes.map((form) => expect.stringMatching(form) as unknown),
        ...(onGit[1] ?? []),
        ...(compared[1] ?? []),
        '- The processes that differ, and in what, are those of the comparison with Apex.',
        'Mark 1 of every run:',
        ...settings.map(({ said }) => `- ${said}: ${mark} on the scratch org, ${mark} on Git.`),
        '4 of 4 runs are made and counted, and 2 of 2 comparisons. The marks of the trial count the runs with Apex, and none of these runs is judged, so mark 2 is left open. No file of a run is kept.',
      ]);
      for (const lines of onOrg) for (const line of marks) expect(lines).toContain(line);
      const found = (count: string): string =>
        `- Outcomes of the key with a field and a value: ${count} found for the processes that were found. For all processes the key has ${outcomes.all}, which nothing here can find.`;
      for (const lines of onOrg) expect(lines).toContain(found(outcomes.org));
      // Of a run on Git only what is not as on the scratch org is said.
      for (const lines of onGit) expect(lines.includes(found(outcomes.git))).toBe(outcomes.git !== outcomes.org);
      // Each side holds something the other lacks.
      const against = folderOf(`scratch-org-${finder}-apex`).numbers.orgAgainstGit;
      if (finder === 'flows') expect(against).toMatchObject({ inBoth: 2, onlyHere: 1, onlyThere: 1, same: 1 });
      else expect(against).toMatchObject({ inBoth: 2, onlyHere: 0, onlyThere: 0, same: 1 });
      expect(text()).not.toMatch(/twin|Waiver_Courtesy/i);
      expectNoSecret(text());
      expect(text()).not.toContain(options.tmp);
      // Nothing of a run is kept.
      expect(readdirSync(options.tmp)).toEqual([]);
    },
    MANY_PROCESSES_MS,
  );

  /** A file that stands in for a command of the step. */
  const standInCommand = (text: string): string => {
    const command = join(dirs.next(), 'command.mjs');
    writeFileSync(command, text);
    return command;
  };
  /**
   * What hears no signal it could handle, as an endless loop, far longer than the step waits for it. It ends all the
   * same, so that a test that is broken off leaves no process that works for ever.
   */
  const BUSY = 'for (const end = Date.now() + 60_000; Date.now() < end; );';
  /** A command of which no run comes, in a moment. */
  const noRun = (): string => standInCommand('process.exitCode = 3;\n');

  it(
    'says which run threw or did not end, in words of a list, goes on with the others, and gives none a login',
    async () => {
      await scratchHolds();
      const seen = join(dirs.next(), 'seen');
      const command = standInCommand(`import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const args = process.argv.slice(2);
/** A process that this one leaves behind, with the stream of its errors open. */
const leftBehind = () => {
  const stdio = ['ignore', 'ignore', 'inherit'];
  const wait = ['-e', 'setTimeout(() => {}, 60_000)'];
  const child = spawn(process.execPath, wait, { stdio, cwd: tmpdir(), detached: true, windowsHide: true });
  child.unref();
  return child.pid;
};
const which = [args[2], args.includes('--no-apex') ? 'no-apex' : 'apex', args[0].includes('repository') ? 'Git' : 'org'].join(' ');
const left = ['flows no-apex org', 'lifecycles no-apex Git'].includes(which) ? leftBehind() : null;
appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ which, args, left, variables: { ...process.env } }) + '\\n');
class WaiverCourtesyError extends Error {}
WaiverCourtesyError.prototype.name = 'WaiverCourtesyError';
const ends = {
  'flows apex org': async () => {
    const { openSnapshot } = await import(${JSON.stringify(pathToFileURL(join(TRIAL, 'src/snapshot.ts')).href)});
    openSnapshot('nowhere', 'nothing');
  },
  'flows no-apex org': () => { ${BUSY} },
  'lifecycles apex org': () => { throw new WaiverCourtesyError('Secret_Plan__c'); },
  'lifecycles no-apex org': () => { process.kill(process.pid, 'SIGUSR2'); return new Promise((done) => setTimeout(done, 9_000)); },
  'flows apex Git': () => { console.error('Secret_Plan__c is not known.'); process.exitCode = 1; },
  // A report that the trial refuses, in the words of the trial.
  'flows no-apex Git': async () => {
    const { writeRun } = await import(${JSON.stringify(pathToFileURL(join(TRIAL, 'src/run-folder.ts')).href)});
    try { writeRun(args[4], {}, { Secret_Plan__c: 'line 7' }, {}); } catch (error) { console.error(error.message); process.exitCode = 1; }
  },
  // It ends well, and leaves nothing.
  'lifecycles apex Git': () => {},
  'lifecycles no-apex Git': () => { null.secretPlan; },
};
await ends[which]();
`);
      const { orgs, asked } = standIns();
      /** The variables of the process of the step when the runs begin. */
      let own: string[] = [];
      const log = publicLog((line) => {
        if (/^\d+ runs of the finders follow/.test(line)) own = Object.keys(process.env);
      });
      const text = (): string => log.lines.join('\n');
      const options = stepOptions(orgs);
      // What the workflow and the runner give the step, which its process holds while the org is there.
      const secrets = {
        ...options.env,
        SF_USE_GENERIC_UNIX_KEYCHAIN: 'true',
        ACTIONS_RUNTIME_TOKEN: 'a-token-of-the-runner',
        KEY_PATH: 'not-a-path-of-programs',
      };
      Object.assign(process.env, secrets);
      await processAppStep(log, fetchedFolder(), { ...options, env: undefined, runCommand: command, runMs: 5_000 });
      expect(log.failed).toBe(true);
      expect(asked.removed).toEqual([SCRATCH_USER]);
      const missing = (finder: string, apex: string): string =>
        `The scratch org and Git are not compared for the finder "${finder}" ${apex} Apex, as a run is missing.`;
      expect(afterTheOrg(text())).toEqual([
        'Salesforce took every file of the package folders of the app as it is.',
        expect.stringMatching(/^8 runs of the finders follow: /),
        expect.stringMatching(
          /^::error::The run of the finder "flows" with Apex on the scratch org threw an error \(EngineError, at packages\/engine\/src\/store\/open\.ts, line \d+\)\. Its message is not shown here\.$/,
        ),
        '::error::The run of the finder "flows" without Apex on the scratch org did not end within 5 seconds and was stopped.',
        '::error::The run of the finder "lifecycles" with Apex on the scratch org threw an error (unknown). Its message is not shown here.',
        process.platform === 'win32'
          ? expect.stringMatching(/^::error::The run of the finder "lifecycles" without Apex on the scratch org /)
          : '::error::The run of the finder "lifecycles" without Apex on the scratch org was stopped by a signal (unknown).',
        'The snapshot of the reference app as Git holds it is complete. It holds 38 files.',
        '::error::The run of the finder "flows" with Apex on Git ended with the exit code 1 and a message that is not shown here.',
        missing('flows', 'with'),
        expect.stringMatching(
          /^::error::The run of the finder "flows" without Apex on Git made a report that the trial does not read, with \d+ problems\.$/,
        ),
        missing('flows', 'without'),
        '::error::The run of the finder "lifecycles" with Apex on Git was not counted: the command for its numbers ended with the exit code 1 and a message that is not shown here.',
        missing('lifecycles', 'with'),
        '::error::The run of the finder "lifecycles" without Apex on Git threw an error (TypeError). Its message is not shown here.',
        missing('lifecycles', 'without'),
        'Mark 1 of every run:',
        '- the finder "flows" with Apex: no run on the scratch org, no run on Git.',
        '- the finder "flows" without Apex: no run on the scratch org, no run on Git.',
        '- the finder "lifecycles" with Apex: no run on the scratch org, no run on Git.',
        '- the finder "lifecycles" without Apex: no run on the scratch org, no run on Git.',
        expect.stringMatching(/^0 of 8 runs are made and counted, and 0 of 4 comparisons\. /),
      ]);
      expect(text()).not.toMatch(/secret|courtesy/i);

      const runs = readFileSync(seen, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as { which: string; left: number | null; variables: Record<string, string> });
      expect(runs.map(({ which }) => which)).toEqual([
        ...['flows apex org', 'flows no-apex org', 'lifecycles apex org', 'lifecycles no-apex org'],
        ...['flows apex Git', 'flows no-apex Git', 'lifecycles apex Git', 'lifecycles no-apex Git'],
      ]);
      // The two processes that were left behind hold a stream of their run open still: the step did not wait for them.
      const left = runs.flatMap((run) => (run.left === null ? [] : [run.left]));
      expect(left).toHaveLength(2);
      for (const pid of left) expect(() => process.kill(pid)).not.toThrow();

      // Every variable that a run or the step itself may still have, and those the system gives a process by itself.
      const passed = ['PATH', 'SystemRoot', 'windir', 'TEMP', 'TMP', 'TMPDIR'];
      const ofTheSystem: Partial<Record<NodeJS.Platform, readonly string[]>> = {
        darwin: ['__CF_USER_TEXT_ENCODING'],
        win32: ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'SYSTEMDRIVE', 'USERDOMAIN', 'USERNAME'],
      };
      const not = (allowed: readonly string[], names: readonly string[]): string[] => {
        const known = new Set(allowed.map((name) => name.toUpperCase()));
        return names.filter((name) => !known.has(name.toUpperCase()));
      };
      expect(own).toContain(Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH'));
      expect(not(passed, own)).toEqual([]);
      for (const { variables: given } of runs) {
        const allowed = [...passed, 'HOME', 'USERPROFILE', ...(ofTheSystem[process.platform] ?? [])];
        expect(not(allowed, Object.keys(given))).toEqual([]);
        // Its home folder is one of the step, not the one the Salesforce library of a login writes to.
        expect(given['HOME']?.startsWith(options.tmp)).toBe(true);
        expect(given['USERPROFILE']).toBe(given['HOME']);
      }
      expect(readdirSync(options.tmp)).toEqual([]);
    },
    MANY_PROCESSES_MS,
  );

  it(
    'says what the runs on the scratch org gave, also where the snapshot of the app from Git does not end',
    async () => {
      await scratchHolds();
      const { orgs } = standIns();
      const { log, text } = collected();
      const orglensCommand = standInCommand(`${BUSY}\n`);
      const options = { ...stepOptions(orgs), finders: ['flows'], orglensCommand, gitSnapshotMs: 1_000 };
      await processAppStep(log, fetchedFolder(), options);
      expect(log.failed).toBe(true);
      const lines = afterTheOrg(text());
      const failed = lines.findIndex((line) => line.startsWith('::error::'));
      expect(lines.slice(0, failed).filter((line) => line.startsWith('- Mark 1 over'))).toEqual(
        Array(2).fill(
          '- Mark 1 over the families approval, care and other: 6 of 6 (100%), 2 of 2 processes and 4 of 4 variants of the key.',
        ),
      );
      expect(lines.slice(failed)).toEqual([
        '::error::The snapshot of the reference app as Git holds it was not taken: the command did not end within 1 second and was stopped.',
        'No finder runs on the app as Git holds it, and nothing is compared.',
        'Mark 1 of every run:',
        '- the finder "flows" with Apex: 6 of 6 (100%) on the scratch org, no run on Git.',
        '- the finder "flows" without Apex: 6 of 6 (100%) on the scratch org, no run on Git.',
        expect.stringMatching(/^2 of 4 runs are made and counted, and 0 of 2 comparisons\. /),
      ]);
    },
    MANY_PROCESSES_MS,
  );

  it('gives a command no variable of a login, also where the process that starts it still has one', async () => {
    const own = dirs.next();
    mkdirSync(own, { recursive: true });
    Object.assign(process.env, { ORGLENS_JWT_DEV_HUB_KEY: 'a key', KEY_PATH: 'a path', HOME: 'the home folder' });
    const command = standInCommand('console.log(JSON.stringify(process.env));');
    const { why, wrote } = await commandOf(own, { args: [command], ms: 15_000, read: true });
    expect(why).toBeNull();
    const given = JSON.parse(wrote) as Record<string, string>;
    expect(Object.keys(given).filter((name) => /orglens|key/i.test(name))).toEqual([]);
    expect(given['HOME']).toBe(join(own, 'home'));
  });

  it.each([
    [
      'names a code of OrgLens',
      `console.log(JSON.stringify({ ok: false, data: null, error: { code: 'SOURCE_NOT_FOUND', message: 'Secret_Plan__c' } })); process.exitCode = 4;`,
      'SOURCE_NOT_FOUND.',
    ],
    [
      'names something that is no code',
      `console.log(JSON.stringify({ ok: false, data: null, error: { code: 'Secret_Plan__c' } })); process.exitCode = 4;`,
      'the command ended with the exit code 4 and a message that is not shown here.',
    ],
    ['writes something else', `console.log('Secret_Plan__c');`, 'the command gave no answer that the step reads.'],
  ])('compares nothing where the command for the snapshot of the app from Git %s', async (_, command, said) => {
    await scratchHolds();
    const { orgs } = standIns();
    const { log, text } = collected();
    const [orglensCommand, runCommand] = [standInCommand(command), noRun()];
    await processAppStep(log, fetchedFolder(), { ...stepOptions(orgs), orglensCommand, runCommand });
    expect(log.failed).toBe(true);
    const lines = afterTheOrg(text());
    const at = lines.indexOf(`::error::The snapshot of the reference app as Git holds it was not taken: ${said}`);
    expect(lines.slice(at - 1, at + 2)).toEqual([
      '::error::The run of the finder "lifecycles" without Apex on the scratch org ended with the exit code 3 and a message that is not shown here.',
      lines[at],
      'No finder runs on the app as Git holds it, and nothing is compared.',
    ]);
    expect(lines.at(-1)).toMatch(/^0 of 8 runs are made and counted, and 0 of 4 comparisons\. /);
    expect(text()).not.toMatch(/secret/i);
  });

  it('runs the finders also where the scratch org could not be deleted, and has failed', async () => {
    await scratchHolds();
    const { orgs, asked } = standIns({ failRemove: true });
    const { log, text } = collected();
    const commands = { runCommand: noRun(), orglensCommand: noRun() };
    await processAppStep(log, fetchedFolder(), { ...stepOptions(orgs), finders: ['flows'], ...commands });
    expect(log.failed).toBe(true);
    expect(asked.removed).toEqual([SCRATCH_USER]);
    const lines = text().split('\n');
    const kept = lines.findIndex((line) => line.startsWith('::error::The scratch org was not deleted: '));
    expect(kept, text()).toBeGreaterThan(-1);
    expect(lines.slice(0, kept).join('\n')).not.toContain('finder');
    expect(lines.slice(kept + 1, kept + 4)).toEqual([
      expect.stringMatching(/^It ends after 1 day\./),
      'Salesforce took every file of the package folders of the app as it is.',
      expect.stringMatching(/^4 runs of the finders follow: /),
    ]);
    expect(lines.at(-1)).toMatch(/^0 of 4 runs are made and counted/);
  });

  it('runs no finder where the snapshot of the scratch org comes too late or does not come', async () => {
    await scratchHolds();
    // Without a snapshot in time: it ends while the org is deleted, and counts for nothing.
    const late = collected();
    const { orgs } = standIns();
    const [command, seen] = [noRun(), join(dirs.next(), 'seen')];
    writeFileSync(command, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(seen)}, '');\n`);
    const options = { ...stepOptions(orgs), runCommand: command };
    await processAppStep(late.log, fetchedFolder(), { ...options, snapshotMs: 1 });
    expect(late.log.failed).toBe(true);
    expect(late.text()).toContain('::error::The snapshot of the scratch org did not end within');
    // The org refuses the first question of the snapshot.
    const none = collected();
    scratch.intercept = (request) =>
      request.body.includes('describeMetadata') ? soapFault('INSUFFICIENT_ACCESS', 'not for this user') : undefined;
    await processAppStep(none.log, fetchedFolder(), options);
    expect(none.log.failed).toBe(true);
    expect(none.text()).toContain('::error::The snapshot of the scratch org did not end: ');
    for (const { text } of [late, none]) {
      expect(text()).not.toMatch(/finder/);
      expect(text().split('\n').at(-1)).toBe('Salesforce took every file of the package folders of the app as it is.');
    }
    expect(existsSync(seen)).toBe(false);
  });

  it('names where a process starts by components of the app alone, and by no name with a word of a login or an id', () => {
    const { log } = collected();
    log.forbid(HUB_USER, CLIENT_ID);
    const app = new Map([
      ['Flow:waiver_ask_spare', 'Waiver_Ask_Spare'],
      ['ApexClass:waivermoves', 'WaiverMoves'],
      ['Flow:waiver_00dxx0000000009', 'Waiver_00Dxx0000000009'],
      [`Flow:${CLIENT_ID.toLowerCase()}`, CLIENT_ID],
    ]);
    const at = (...components: string[]): string =>
      startsAt(log, app, { starts: components.map((component) => ({ component })) } as never);
    expect(at('Flow:waiver_ask_spare')).toBe('Flow Waiver_Ask_Spare');
    // A part is named by the component that holds it, once.
    expect(at('ApexClass:waivermoves#method:start()', 'ApexClass:waivermoves', 'Flow:waiver_ask_spare')).toBe(
      'ApexClass WaiverMoves and Flow Waiver_Ask_Spare',
    );
    expect(at('Flow:waiver_ask_twin')).toBe('1 component that is not of the app');
    expect(at('Flow:waiver_ask_twin', 'Flow:waiver_ask_spare', 'Flow:another')).toBe(
      'Flow Waiver_Ask_Spare and 2 components that are not of the app',
    );
    expect(at('Flow:waiver_00dxx0000000009')).toBe('Flow (a name that is not shown)');
    expect(at(`Flow:${CLIENT_ID.toLowerCase()}`)).toBe('Flow (a name that is not shown)');
  });

  it('has time for every run within the limit that the workflow gives the step', () => {
    const workflow = readFileSync(join(FIXTURES_DIR, '../.github/workflows/live-org.yml'), 'utf8');
    const [, minutes] =
      /- name: Deploy the reference app of the process trial.*?\n {8}timeout-minutes: (\d+)\n/s.exec(workflow) ?? [];
    // The scratch org may take 20 minutes, the deploy 20 and the snapshot 30. The rest is for the logins and the delete.
    expect(70 + longestMs() / 60_000 + 5).toBeLessThanOrEqual(Number(minutes));
  });

  it('runs no finder where the app is refused, and the last line says that the deploy counts', async () => {
    await scratchHolds();
    metadata.deployProblems.push({
      type: 'Flow',
      fullName: 'Waiver_Sweep',
      fileName: 'flows/Waiver_Sweep.flow',
      problem: 'A problem',
    });
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await processAppStep(log, fetchedFolder(), stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text()).not.toMatch(/finder/);
    expect(text().split('\n').at(-1)).toBe(
      'This run counts as one failed deploy of the app (decision record 0245, point 5).',
    );
    expect(asked.removed).toEqual([SCRATCH_USER]);
  });

  it('takes the key and the rows that the manifest names in the fetched folder, and not its workspace', () => {
    const folder = fetchedFolder();
    expect(processInputs(folder)).toMatchObject({
      app: join(folder, 'reference-sfdx'),
      manifest: {
        key: join(folder, 'keys/reference-app.yaml'),
        families: ['approval', 'care', 'other'],
        configuration: [
          { object: 'Waiver_Step__c', export: join(folder, 'manifests/rows/Waiver_Step__c.csv') },
          { object: 'Waiver_Rule__c', export: join(folder, 'manifests/rows/Waiver_Rule__c.csv') },
        ],
      },
    });
  });

  it.each([
    ['../keys/reference-app.yaml', '../../reference-app.yaml', 'names a key outside the fetched folder.'],
    ['../keys/reference-app.yaml', '/etc/hostname', 'names a key outside the fetched folder.'],
    ['../keys/reference-app.yaml', '../keys/another.yaml', 'names another key than keys/reference-app.yaml.'],
    ['key: ../keys/reference-app.yaml\n', '', 'names no key.'],
    ['version: 1', 'version: 2', 'is not one the trial reads. See line 1 of it.'],
    ['project: waiver-sfdx', 'project: [', 'is not one the trial reads. '],
    ['waiver-sfdx', 'other-sfdx', 'name different projects.'],
    ['rows/Waiver_Rule__c.csv', '../../rows.csv', 'number 2 of the manifest leads to no place below manifests/rows'],
    ['rows/Waiver_Step__c.csv', '/etc/hostname', 'number 1 of the manifest leads to no place below manifests/rows'],
    // A file of the fetched folder that holds no rows: another key, and the manifest itself.
    [
      'rows/Waiver_Step__c.csv',
      '../keys/another.yaml',
      'number 1 of the manifest leads to no place below manifests/rows',
    ],
    [
      'rows/Waiver_Step__c.csv',
      'rows/../reference-app.yaml',
      'number 1 of the manifest leads to no place below manifests/rows',
    ],
    ['rows/Waiver_Step__c.csv', 'rows/missing.csv', 'does not hold the rows of the configuration object number 1'],
    ['rows/Waiver_Step__c.csv', 'rows', 'number 1 of the manifest leads to no place below manifests/rows'],
    ['rows/Waiver_Step__c.csv', 'rows/a-folder', 'does not hold the rows of the configuration object number 1'],
  ])('refuses a manifest with "%s" as "%s" before anything is sent', async (from, to, said) => {
    expect(MANIFEST).toContain(from);
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    const folder = fetchedFolder(MANIFEST.replace(from, to));
    await processAppStep(log, folder, stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text()).toContain(said);
    expect(text()).toMatch(/^::error::The [^\n]* Nothing was sent\.$/);
    expect(text()).not.toContain(folder);
    expect(asked.created).toEqual([]);
    expect(hub.requests).toEqual([]);
  });

  it('refuses a folder without the app, the manifest or the key, and a key or rows the trial does not read', () => {
    const without = (path: string): ReturnType<typeof processInputs> => {
      const folder = fetchedFolder();
      rmSync(join(folder, path), { recursive: true });
      return processInputs(folder);
    };
    expect(without('reference-sfdx')).toBe('The folder the tool was given holds no folder reference-sfdx.');
    expect(without('manifests')).toBe('The folder the tool was given holds no manifest manifests/reference-app.yaml.');
    expect(without('keys')).toBe('The folder the tool was given holds no key keys/reference-app.yaml.');
    const folder = fetchedFolder();
    writeFileSync(join(folder, 'manifests/rows/Waiver_Rule__c.csv'), 'Id,Name\n1\n');
    expect(processInputs(folder)).toBe(
      'The file of the rows of the configuration object number 2 of the manifest is not one the trial reads. See line 2 of it.',
    );
    writeFileSync(
      join(folder, 'keys/reference-app.yaml'),
      'version: 1\nproject: waiver-sfdx\nprocesses:\n  - id: P1\n',
    );
    expect(processInputs(folder)).toBe('The key keys/reference-app.yaml is not one the trial reads. See line 4 of it.');
  });

  // Windows lets only an administrator make a link.
  it.skipIf(process.platform === 'win32')('refuses the app, the manifest, the key and the rows behind a link', () => {
    /** The answer where `path` of the fetched folder is moved to `to`, and a link stands in its place. */
    const linked = (path: string, to?: string): ReturnType<typeof processInputs> => {
      const folder = fetchedFolder();
      const target = to === undefined ? join(dirs.next(), 'moved') : join(folder, to);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(folder, path), target, { recursive: true });
      rmSync(join(folder, path), { recursive: true });
      symlinkSync(target, join(folder, path));
      return processInputs(folder);
    };
    const said = (what: string): string =>
      `The fetched folder holds ${what} as a link, or in a folder that is one. Only files and folders are read.`;
    const rows =
      'The path of the rows of the configuration object number 1 of the manifest leads to no place below manifests/rows in the fetched folder.';
    // Out of the fetched folder, and to another place in it.
    for (const to of [undefined, 'moved']) {
      expect(linked('reference-sfdx', to)).toBe(said('the folder reference-sfdx'));
      expect(linked('manifests/reference-app.yaml', to)).toBe(said('the manifest manifests/reference-app.yaml'));
      expect(linked('manifests', to)).toBe(said('the manifest manifests/reference-app.yaml'));
      expect(linked('keys/reference-app.yaml', to)).toBe(said('the key keys/reference-app.yaml'));
      expect(linked('keys', to)).toBe(said('the key keys/reference-app.yaml'));
      expect(linked('manifests/rows', to)).toBe(rows);
      expect(linked('manifests/rows/Waiver_Step__c.csv', to)).toBe(rows);
    }
    // The fetched folder itself may lie behind a link, as the temporary folder of a system can.
    const folder = join(dirs.next(), 'fetched');
    mkdirSync(dirname(folder), { recursive: true });
    symlinkSync(fetchedFolder(), folder);
    expect(processInputs(folder)).toMatchObject({ app: join(folder, 'reference-sfdx') });
  });
});

describe('fetching the app as data', () => {
  const script = fileURLToPath(new URL('../../../scripts/fetch-process-app.mjs', import.meta.url));
  const BRANCH = 'claude/process-trial-sealed';
  const runWith = (variables: NodeJS.ProcessEnv, ...args: string[]): { code: number | null; output: string } => {
    const env = { ...testGitEnvironment(), ...variables };
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
    return { code: result.status, output: `${result.stdout}${result.stderr}`.replaceAll('\r\n', '\n') };
  };
  const run = (...args: string[]) => runWith({}, ...args);
  const PROJECT_FILE = 'trial/process/measured/reference-sfdx/sfdx-project.json';
  /** A repository with a commit on `main` and, checked out, the branch of the app at the same commit. */
  const repository = (): TestRepo => {
    const repo = createRepo(dirs.next());
    repo.write('README.md', 'main\n');
    repo.commit();
    repo.git('checkout', '--quiet', '-b', BRANCH);
    return repo;
  };

  it('writes the folder of the branch as its bytes are, and prints the full commit', () => {
    const repo = repository();
    // Attributes with which a checkout would write other bytes than the commit holds.
    repo.write('.gitattributes', '*.txt text eol=crlf ident\n');
    repo.write('trial/process/measured/reference-sfdx/sfdx-project.json', '{}\n');
    repo.write('trial/process/measured/reference-sfdx/a folder/text.txt', 'one\n$Id$\n');
    repo.write('trial/process/measured/reference-sfdx/bytes.bin', Buffer.from([0, 13, 10, 255]));
    repo.write('trial/process/other.md', 'not of the folder\n');
    const commit = repo.commit();
    const target = join(dirs.next(), 'process-app');
    expect(run(target, repo.dir)).toEqual({
      code: 0,
      output:
        `The reference app is taken from the commit ${commit} of the branch ${BRANCH}.\n` +
        'The folder trial/process/measured is written as data: 3 files, 16 bytes.\n',
    });
    expect(readdirSync(target)).toEqual(['reference-sfdx']);
    expect(readdirSync(join(target, 'reference-sfdx')).sort()).toEqual(['a folder', 'bytes.bin', 'sfdx-project.json']);
    expect(readFileSync(join(target, 'reference-sfdx/a folder/text.txt'), 'utf8')).toBe('one\n$Id$\n');
    expect([...readFileSync(join(target, 'reference-sfdx/bytes.bin'))]).toEqual([0, 13, 10, 255]);

    // It writes into no folder that is there already.
    expect(run(target, repo.dir)).toEqual({
      code: 1,
      output: '::error::The reference app was not fetched. The folder to write to exists already.\n',
    });
    expect(existsSync(join(target, 'reference-sfdx/sfdx-project.json'))).toBe(true);
  });

  it('says that the branch, the folder or the app in it is missing', () => {
    const repo = createRepo(dirs.next());
    repo.write('trial/process/measured/reference-sfdx/sfdx-project.json', '{}\n');
    repo.commit();
    const target = join(dirs.next(), 'process-app');
    expect(run(target, repo.dir)).toEqual({
      code: 1,
      output: `::error::The reference app was not fetched. The repository has no branch ${BRANCH}, which holds the app.\n`,
    });

    const other = repository();
    const head = other.git('rev-parse', 'HEAD');
    expect(run(target, other.dir).output).toBe(
      `::error::The reference app was not fetched. The branch ${BRANCH} has no folder trial/process/measured at the commit ${head}.\n`,
    );
    other.write('trial/process/measured/keys/one.yaml', 'version: 1\n');
    const later = other.commit();
    expect(run(target, other.dir).output).toBe(
      `::error::The reference app was not fetched. The folder trial/process/measured of the branch ${BRANCH} has no folder reference-sfdx at the commit ${later}.\n`,
    );
    // A repository that is not there, without what Git says of it.
    expect(run(target, join(dirs.next(), 'nowhere')).output).toMatch(
      /^::error::The reference app was not fetched\. The repository did not say its branches\. Git ended with the code \d+\.\n$/,
    );
    expect(run().output).toBe(
      '::error::The reference app was not fetched. The script takes the folder to write to, and nothing else.\n',
    );
    expect(existsSync(target)).toBe(false);
  });

  it('refuses a link, which could lead out of the folder, and leaves nothing behind', () => {
    const repo = repository();
    repo.write('trial/process/measured/reference-sfdx/sfdx-project.json', '{}\n');
    repo.write('elsewhere', '/etc/hostname');
    // Written as Git keeps a link, so that the test runs on a system that makes none.
    const id = repo.git('hash-object', '-w', 'elsewhere');
    repo.commit();
    repo.git('update-index', '--add', '--cacheinfo', `120000,${id},trial/process/measured/reference-sfdx/linked`);
    repo.git('commit', '--quiet', '--message', 'A link');
    const target = join(dirs.next(), 'process-app');
    expect(run(target, repo.dir)).toEqual({
      code: 1,
      output:
        '::error::The reference app was not fetched. The folder trial/process/measured of the branch holds a link or another thing that is no plain file.\n',
    });
    expect(existsSync(target)).toBe(false);
  });

  /** An entry of a tree as Git keeps it: the mode, the name and the id. */
  type Entry = readonly [mode: string, name: string, id: string];

  it.each<[string, (outside: Entry, tree: (...entries: Entry[]) => string) => Entry]>([
    ['a folder with the name ".."', (outside, tree) => ['40000', '..', tree(outside)]],
    ['a name that begins with "../"', ([mode, name, id]) => [mode, `../${name}`, id]],
    ['a name with a backslash', ([mode, name, id]) => [mode, `..\\${name}`, id]],
  ])('refuses a path that leads out of the folder by %s, and leaves nothing behind', (_, leadingOut) => {
    const repo = repository();
    const raw = join(dirs.next(), 'raw');
    // Git makes no tree with such a name by itself, and keeps one that it is given byte by byte.
    const tree = (...entries: Entry[]): string => {
      const bytes = entries.map(([mode, name, id]) =>
        Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(id, 'hex')]),
      );
      writeFileSync(raw, Buffer.concat(bytes));
      return repo.git('hash-object', '--literally', '-t', 'tree', '-w', raw);
    };
    writeFileSync(raw, '{}\n');
    const blob = repo.git('hash-object', '-w', raw);
    const app: Entry = ['40000', 'reference-sfdx', tree(['100644', 'sfdx-project.json', blob])];
    const measured = tree(leadingOut(['100644', 'astray.txt', blob], tree), app);
    const root = tree(['40000', 'trial', tree(['40000', 'process', tree(['40000', 'measured', measured])])]);
    repo.git('update-ref', `refs/heads/${BRANCH}`, repo.git('commit-tree', '-m', 'A path', root));

    const parent = dirs.next();
    expect(run(join(parent, 'process-app'), repo.dir)).toEqual({
      code: 1,
      output:
        '::error::The reference app was not fetched. A path of the folder trial/process/measured of the branch leads out of it.\n',
    });
    expect(readdirSync(parent)).toEqual([]);
  });

  // The transport of Git that runs a program is started in another way on Windows. The workflow runs on Linux.
  it.skipIf(process.platform === 'win32')(
    'writes the files of the commit it prints, also where the branch moves',
    () => {
      const repo = repository();
      repo.write(PROJECT_FILE, '"first"\n');
      const first = repo.commit();
      // GitHub hands out a commit by its id, also where it is no longer the one of a branch.
      repo.git('config', 'uploadpack.allowAnySHA1InWant', 'true');
      // A repository that is reached through a program, which moves the branch once it has said where the branch is.
      const folder = dirs.next();
      const server = join(folder, 'server.mjs');
      writeFileSync(
        server,
        `import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
const [dir, moved, file] = process.argv.slice(2);
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
const served = spawnSync('git', ['upload-pack', dir], { stdio: 'inherit', env });
if (!existsSync(moved)) {
  writeFileSync(file, '"second"\\n');
  const user = ['-c', 'user.name=OrgLens Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false'];
  const { status } = spawnSync('git', ['-C', dir, ...user, 'commit', '--quiet', '-am', 'second'], { stdio: 'ignore', env });
  writeFileSync(moved, String(status));
}
process.exitCode = served.status ?? 1;
`,
      );
      const moved = join(folder, 'moved');
      const program = [process.execPath, server, repo.dir, moved, join(repo.dir, ...PROJECT_FILE.split('/'))];
      // The script starts Git without the variables of Git, so what lets Git run a program stands in the home folder.
      writeFileSync(join(folder, '.gitconfig'), '[protocol "ext"]\n\tallow = always\n');
      const target = join(folder, 'process-app');
      const address = `ext::${program.map((part) => part.replace(/[% ]/g, '%$&')).join(' ')}`;
      expect(runWith({ HOME: folder }, target, address)).toEqual({
        code: 0,
        output:
          `The reference app is taken from the commit ${first} of the branch ${BRANCH}.\n` +
          'The folder trial/process/measured is written as data: 1 files, 8 bytes.\n',
      });
      expect(readFileSync(moved, 'utf8')).toBe('0');
      expect(repo.git('rev-parse', BRANCH)).not.toBe(first);
      expect(readFileSync(join(target, 'reference-sfdx/sfdx-project.json'), 'utf8')).toBe('"first"\n');
    },
  );

  it('is led to no other repository by a variable of Git', () => {
    const [repo, other] = [repository(), repository()];
    for (const [one, text] of [
      [repo, 'right'],
      [other, 'wrong'],
    ] as const) {
      one.write(PROJECT_FILE, `"${text}"\n`);
      one.commit();
    }
    const target = join(dirs.next(), 'process-app');
    const variables = {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: `url.${other.dir}.insteadOf`,
      GIT_CONFIG_VALUE_0: repo.dir,
    };
    expect(runWith(variables, target, repo.dir).output).toContain(repo.git('rev-parse', 'HEAD'));
    expect(readFileSync(join(target, 'reference-sfdx/sfdx-project.json'), 'utf8')).toBe('"right"\n');
  });
});
