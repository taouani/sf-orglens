/**
 * The tools of the live-org workflow (`test/live`), against a mock org on
 * this machine. The real runs are the ones of the workflow. These tests
 * cover what a real run cannot be trusted with: that a tool says what
 * happened, and that nothing of the login or of the org reaches its output.
 */
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MetadataRequestError } from '../src/sources/org-http.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { fixtureDependencyRows } from './helpers/fixture-dependencies.ts';
import { dependencyRow, mockDependencies, type MockDependencies } from './helpers/mock-dependencies.ts';
import {
  metadataFromSource,
  soapFault,
  type DeployProblem,
  type MockMetadata,
  type SentDeploy,
} from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import {
  changedOnce,
  deployFixture,
  DRAFT_CHANGES,
  DRAFT_ONLY_FIELD,
  fixtureWords,
  FLOW_WITH_DRAFT,
  MADE_UP_USER,
  shownProblem,
} from './live/deploy-fixture.ts';
import { everydayWords, publicLog, type PublicLog } from './live/public-log.ts';
import { probeOrg } from './live/probe-org.ts';
import { accessOf, compareAccess, isWhole, measureAccess, readAccessFile } from './live/measure-access.ts';
import {
  CHANGES,
  changeZips,
  measureDates,
  membersOf,
  moveLines,
  movesOf,
  partsOnly,
  REFRESH_CHANGES,
  SENT,
  sentOf,
  type Listing,
} from './live/measure-dates.ts';
import {
  comparisonLines,
  conditionForm,
  descriptionLines,
  DESCRIPTIONS_HEADING,
  OBJECT_LIST_HEADING,
  objectListLines,
  failedRequestLines,
  meaningLines,
  textShape,
  flowLines,
  flowVersionLines,
  flowVersionsNotReadLine,
  missingLines,
  nameForm,
  namePlaces,
  objectKind,
  phaseLines,
  notXmlLines,
  placeForm,
  readOrg,
  remarkForm,
  rowsByTypes,
  standardObjectLines,
  textForm,
} from './live/read-org.ts';
import type { DependencyRow } from '../src/sources/dependency-api.ts';
import { fixtureComponents, fixtureFiles } from './live/test-org.ts';
import {
  historyValidations,
  manifestOf,
  namedIn,
  validateChanges,
  validationTitle,
  verdictLines,
} from './live/validate-changes.ts';
import { buildKey, type ComponentKey } from '../src/core/keys.ts';
import type { ComparisonReport } from '../src/api/compare.ts';

const FIXTURE = join(FIXTURES_DIR, 'billing-sfdx', 'force-app');
/** The heading of the lines about the cross-check. */
const CROSS_CHECK =
  'The cross-check with the Dependency API of Salesforce (MetadataComponentDependency, and FlowDefinition and Flow for the versions of flows)';
const ORG_ID = '00Dxx0000000001EAA';
const USERNAME = 'ci.user@orglens-test.example';
const CLIENT_ID = '3MVG9clientidofthetestorg';

/** A key pair made for the test. No key is ever kept in the repository. */
const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const dirs = tempDirs();
let mock: MockOrg;
let metadata: MockMetadata;
let dependencies: MockDependencies;

beforeAll(async () => {
  mock = await startMockOrg({ orgId: ORG_ID });
});
afterAll(async () => {
  await mock.close();
});
beforeEach(async () => {
  metadata = await metadataFromSource(FIXTURE);
  metadata.pollsBeforeDone = 0;
  mock.metadata = metadata;
  // What the Dependency API of the org reports: the references of the answer key that Salesforce knows of.
  dependencies = mockDependencies(fixtureDependencyRows(metadata));
  mock.dependencies = dependencies;
  mock.key = { username: USERNAME, clientId: CLIENT_ID, publicKey: pair.publicKey };
});
afterEach(() => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.key = null;
  mock.intercept = null;
  dirs.cleanUp();
});

/** The variables the workflow gives a step, for the mock org. */
const environment = (): Record<string, string | undefined> => ({
  ...process.env,
  ORGLENS_JWT_TEST_ORG_LOGIN_URL: mock.url,
  ORGLENS_JWT_TEST_ORG_USERNAME: USERNAME,
  ORGLENS_JWT_TEST_ORG_CLIENT_ID: CLIENT_ID,
  ORGLENS_JWT_TEST_ORG_KEY: pair.privateKey,
});

/** What must never stand in the output of a tool. */
const secrets = (): string[] => [
  mock.url,
  new URL(mock.url).host,
  '127.0.0.1',
  USERNAME,
  'orglens-test.example',
  CLIENT_ID,
  ORG_ID,
  ORG_ID.slice(0, 15),
  'session-',
  'PRIVATE KEY',
  'Mock User',
];

function expectNoSecret(output: string): void {
  for (const secret of secrets()) expect(output).not.toContain(secret);
}

const collected = (): { log: PublicLog; text: () => string } => {
  const log = publicLog(() => undefined);
  return { log, text: () => log.lines.join('\n') };
};

describe('what a step of the live-org workflow may print', () => {
  it('prints a line of its own, and replaces a line that holds a word of the settings', () => {
    const printed: string[] = [];
    const log = publicLog((line) => printed.push(line));
    log.forbid('https://acme-dev-ed.my.salesforce.example', 'jane@acme.example', '3MVG9secretclient', null, undefined);
    log.say('Deployed: 12 of 12.');
    log.say('The org is at acme-dev-ed.my.salesforce.example.');
    log.say('The domain is ACME-DEV-ED.');
    log.say('The user is someone@acme.example.');
    log.say('The app is 3MVG9secretclient.');
    log.say('The org is 00D5e000000abcd and no other.');
    const hidden = 'A line is not shown here, because it holds a word of the settings of the login.';
    expect(printed).toEqual(['Deployed: 12 of 12.', hidden, hidden, hidden, hidden, hidden]);
    expect(log.lines).toEqual(printed);
    expect(log.failed ? log.lines : []).toEqual([]);
  });

  it('does not lose every line to an everyday word in a user name or to a short word', () => {
    const { log, text } = collected();
    log.forbid('test@org.example', 'abc');
    log.say('The test org was read. abc');
    expect(text()).toBe('The test org was read. abc');
  });

  it('does not take the first word of an address that every org is logged in to for a word of the org', () => {
    const { log, text } = collected();
    log.forbid('https://login.salesforce.com', 'https://test.salesforce.com');
    log.say('The login to the test org failed.');
    expect(text()).toBe('The login to the test org failed.');
  });

  it('keeps one line one line', () => {
    const { log, text } = collected();
    log.say('first\n::error::second\r\nthird');
    expect(text()).toBe('first ::error::second third');
  });

  it.each([
    // `##[` begins a command wherever it stands, and `::` where only white space stands before it.
    ['- ApexClass ##[error]Invoice', '- ApexClass #[error]Invoice'],
    ['- ApexClass ####[group]Invoice ## [1]', '- ApexClass #[group]Invoice ## [1]'],
    ['::add-mask::Invoice', ': :add-mask::Invoice'],
    ['  ::stop-commands::Invoice', '  : :stop-commands::Invoice'],
    ['\u2028::error file=Invoice::text', ' : :error file=Invoice::text'],
    ['a name with ::add-mask::Invoice in it', 'a name with ::add-mask::Invoice in it'],
    // What is not seen, or changes how the rest is seen, is shown as a sign.
    ['\u001b[31mred\u0000 a\u200bb \u202eback', '\ufffd[31mred\ufffd a\ufffdb \ufffdback'],
    ['one#\u200b#[error]line', 'one#\ufffd#[error]line'],
    ['one\tline\u2029and one', 'one line and one'],
    // The commands of a tool itself stay, and the runner makes no line end of what a name in them holds.
    ['::warning::Layout Invoice%0A##[error]a, 100%', '::warning::Layout Invoice%250A#[error]a, 100%'],
    ['Layout Invoice%0A', 'Layout Invoice%0A'],
  ])('gives the runner of the workflow no command but its own: %j', (line, printed) => {
    const { log, text } = collected();
    log.say(line);
    expect(text()).toBe(printed);
  });

  it('makes the first line of a failure safe for the runner as well', () => {
    const { log, text } = collected();
    log.fail(['The file ##[error]Invoice failed.', '::add-mask::Invoice']);
    expect(text()).toBe('::error::The file #[error]Invoice failed.\n: :add-mask::Invoice');
  });

  it('takes a value only in the form of its kind', () => {
    const { log } = collected();
    log.forbid('https://acme.example');
    expect(log.code('REQUEST_LIMIT_EXCEEDED')).toBe('REQUEST_LIMIT_EXCEEDED');
    expect(log.code('Request limit exceeded for acme')).toBeNull();
    expect(log.code(undefined)).toBeNull();
    expect(log.name('CustomField')).toBe('CustomField');
    expect(log.name('Invoice__c')).toBeNull();
    expect(log.name('Acme')).toBeNull();
    expect(log.name('two words')).toBeNull();
    expect(log.version('68.0')).toBe('68.0');
    expect(log.version('68.0 of acme')).toBeNull();
    expect(log.count(12)).toBe('12');
    expect(log.count('12')).toBe('unknown');
  });

  it('marks the first line of a failure as the error of the run', () => {
    const { log, text } = collected();
    log.fail(['The step failed for a reason.', 'More about it.']);
    expect(text()).toBe('::error::The step failed for a reason.\nMore about it.');
    expect(log.failed).toBe(true);
  });
});

/**
 * A flow, with names of elements of its file, one of their values, or a path of fields. The apostrophe comes in
 * two forms, a name may stand in quotes, and the comma may be missing: the public log would have shown the same
 * words for each.
 */
const FLOW_PROBLEMS: readonly string[] = [
  // The problem as the second deploy of 23 November 2026 printed it.
  'field integrity exception: unknown (When the TriggerType field is set to "RecordBeforeSave", the $Record.Account__r.Is_Key_Account__c field isn\'t supported.)',
  "field integrity exception: unknown (When the triggerType field is set to RecordBeforeSave, the customErrors field isn't supported.)",
  'field integrity exception: unknown (When the triggerType field is set to RecordBeforeSave, the filterFormula field isn’t supported.)',
  "field integrity exception: unknown (When the 'triggerType' field is set to 'RecordBeforeSave', the 'filterFormula' field isn't supported.)",
  'field integrity exception: unknown (When the "triggerType" field is set to "RecordBeforeSave", the "filterFormula" field isn\'t supported.)',
  'field integrity exception: unknown (When the “triggerType” field is set to “RecordBeforeSave”, the ‘filterFormula’ field isn’t supported.)',
  "field integrity exception: unknown (When the triggerType field is set to RecordBeforeSave the filterFormula field isn't supported.)",
  "field integrity exception: unknown (When the isFieldError field is set to true, the fieldSelection field isn't supported.)",
];

describe('a problem of a deploy, as it is printed', () => {
  const { log } = collected();
  log.forbid('https://acme.example');
  const words = fixtureWords();
  const where = 'The page "Deployment Status" in the Setup of the test org shows it.';

  it.each([
    'Variable does not exist: Amount__c',
    'Invalid type: InvoiceSelector',
    'Method does not exist or incorrect signature: void post(List<Invoice__c>) from the type InvoiceService',
    'Method does not exist or incorrect signature: void post(Map<Id, List<Invoice__c>>, String) from the type InvoiceService',
    "No such column 'Total__c' on entity 'Invoice__c'. If you are attempting to use a custom field, be sure to append the '__c' after the custom field name. Please reference your WSDL or the describe call for the appropriate names.",
    "Unexpected token '}'.",
    "Missing ';' at 'return'",
    'Field Amount__c does not exist. Check spelling.',
    // A global variable of a formula, of the fixture project and of the platform.
    'Field $User.Department does not exist. Check spelling.',
    'Field $RecordType.Name does not exist. Check spelling.',
    'Field Status__c is a picklist field. Picklist fields are only supported in certain functions.',
    'Illegal assignment from Decimal to String',
    'Entity is not org-accessible',
    ...FLOW_PROBLEMS,
  ])('shows the known form: %s', (problem) => {
    expect(shownProblem(log, problem, words)).toBe(problem);
  });

  // The form for a flow is written from these words and from nothing else, so every text it takes has to give
  // exactly them. A text that gave other words would be one the run of 23 November 2026 did not see.
  it.each(FLOW_PROBLEMS)(
    'has, for a flow, a form whose everyday words are those of the refused deploy: %s',
    (problem) => {
      expect(everydayWords(problem)).toBe('field … unknown (When the … field is set to … the … field … supported.)');
    },
  );

  it.each([
    // Words the refused deploy would have shown, or a name that is more than one word.
    'field integrity exception: unknown (When the triggerType field is set to RecordBeforeSave, the customErrors field is not supported.)',
    "field integrity exception: unknown (When the Trigger Type field is set to RecordBeforeSave, the customErrors field isn't supported.)",
    "field integrity exception: unknown (When the start element's triggerType field is set to RecordBeforeSave, the customErrors field isn't supported.)",
    // A quote is taken at a name and nowhere else.
    "field integrity exception: unknown (When the 'triggerType field' is set to RecordBeforeSave, the customErrors field isn't supported.)",
  ])('does not take another wording for the form of a flow: %s', (problem) => {
    expect(shownProblem(log, problem, words)).toMatch(/^not shown, because it is not of a known form\. /);
  });

  it.each([
    ['Something Salesforce never said before about https://other.example', '… before …'],
    [
      'Variable does not exist: Amount__c and more that is not of the form',
      '… does not exist: … and more that is not of the …',
    ],
    // A signature is not a place for prose.
    ['Invalid type: the quick brown fox of Initech Corp jumps over the lazy admin', 'Invalid type: the … of … the …'],
    [
      'Illegal assignment from everything the org said about Initech to nothing at all',
      '… from … the org … to … at all',
    ],
    // A name in quotes stays out as a whole, with the everyday words it holds.
    ["Something of the layout named 'Default Use' cannot be found", '… of the … named … cannot be found'],
    // A problem with a formula, as a deploy can report it: what it is about stays out, what kind it is comes out.
    [
      'The default value formula for Region__c uses a function that is not supported: TEXT of the picklist Secret_Plan__c',
      'The default value formula for … a function that is not supported: … of the …',
    ],
  ])('shows of a text of another form its everyday words and nothing else: %s', (problem, everyday) => {
    expect(shownProblem(log, problem, words)).toBe(
      `not shown, because it is not of a known form. ${where} Its everyday words: ${everyday}`,
    );
  });

  it.each(['', undefined, 'Initech 42'])('shows nothing of a text without an everyday word: %s', (problem) => {
    expect(shownProblem(log, problem, words)).toBe(`not shown, because it is not of a known form. ${where}`);
  });

  it.each([
    'Variable does not exist: Secret_Plan__c.Takeover_Date__c',
    'Invalid type: SecretPlan',
    'Invalid type: acme',
    'Illegal assignment from Decimal to Initech',
    "Unexpected token 'SecretPlan'.",
    'Field $Secret.Plan does not exist. Check spelling.',
    // A variable of the platform with a field the fixture project does not hold.
    'Field $User.Secret_Plan__c does not exist. Check spelling.',
    'Field Secret_Plan__c is a picklist field. Picklist fields are only supported in certain functions.',
    'Method does not exist or incorrect signature: void post(List<Secret_Plan__c>) from the type InvoiceService',
    "field integrity exception: unknown (When the triggerType field is set to RecordBeforeSave, the SecretPlan field isn't supported.)",
    "field integrity exception: unknown (When the 'triggerType' field is set to 'SecretPlan', the 'filterFormula' field isn't supported.)",
    // A path as Salesforce wrote one, with one word that is not of the fixture project.
    'field integrity exception: unknown (When the TriggerType field is set to "RecordBeforeSave", the $Record.Account__r.Secret_Plan__c field isn\'t supported.)',
  ])('does not show a known form that names something the fixture project does not hold: %s', (problem) => {
    expect(shownProblem(log, problem, words)).toBe(
      `not shown, because it names something that is not in the fixture project. ${where}`,
    );
  });

  it('shows of a problem about something else than a component of the fixture project only a form without names', () => {
    expect(shownProblem(log, 'Entity is not org-accessible', words, false)).toBe('Entity is not org-accessible');
    const about = `not shown, because it is about something that is not a component of the fixture project. ${where}`;
    expect(shownProblem(log, 'Variable does not exist: Amount__c', words, false)).toBe(about);
    // A name that is an everyday word stays out too: the form is known, so the place is known to hold a name.
    expect(shownProblem(log, 'Invalid type: Settings', words, false)).toBe(about);
    expect(shownProblem(log, 'Variable does not exist: Profile', words, false)).toBe(about);
    expect(shownProblem(log, 'Field $User.Default does not exist. Check spelling.', words, false)).toBe(about);
  });

  it('shows of a class that has to be compiled again only that it is one', () => {
    expect(
      shownProblem(log, 'Dependent class is invalid and needs recompilation:\n Class Other : whatever', words),
    ).toBe('Dependent class is invalid and needs recompilation. What follows it is not shown.');
  });
});

describe('how the files that came back differ in what they mean', () => {
  const field = (inner: string): string =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<CustomField xmlns="http://soap.sforce.com/2006/04/metadata">\n    <fullName>A__c</fullName>\n${inner}</CustomField>\n`;
  const workflow = (user: string): string =>
    `<Workflow><outboundMessages><fullName>Notify</fullName><integrationUser>${user}</integrationUser></outboundMessages></Workflow>`;
  const ours = new Map(
    Object.entries({
      'classes/A.cls': 'class A {\n}\n',
      'classes/B.cls': 'class B {\n  // secret plans\n}\n',
      'classes/C.cls': 'class C {\n  // secret\n}\n',
      'objects/X__c/fields/A__c.field-meta.xml': field('    <label>A</label>\n'),
      'objects/X__c/fields/B__c.field-meta.xml': field('    <description>secret words</description>\n'),
      'objects/X__c/fields/C__c.field-meta.xml': field('    <label>C</label>\n'),
      'profiles/P.profile-meta.xml':
        '<Profile><classAccesses><apexClass>A</apexClass><enabled>true</enabled></classAccesses><custom>true</custom></Profile>',
      'profiles/Q.profile-meta.xml': '<Profile><custom>true</custom><description>secret words</description></Profile>',
      'workflows/X__c.workflow-meta.xml': workflow(MADE_UP_USER),
      'pages/Missing.page': '<apex:page/>',
    }).map(([path, text]) => [path, Buffer.from(text)]),
  );
  const theirs = new Map(
    Object.entries({
      'classes/A.cls': 'class A {\r\n}',
      'classes/B.cls': 'class B {\n  // other secret plans\n}\n',
      'classes/C.cls': 'class C {\n\t//   secret\n}\n',
      'objects/X__c/fields/A__c.field-meta.xml': field(
        '    <label>A</label>\n    <trackTrending>false</trackTrending>\n',
      ),
      'objects/X__c/fields/B__c.field-meta.xml': field('    <description>other secret</description>\n'),
      'objects/X__c/fields/C__c.field-meta.xml': field(
        '    <label>C</label>\n    <somethingNew>maybe</somethingNew>\n',
      ),
      // The org writes an entry for a class of its own, which the project does not define.
      'profiles/P.profile-meta.xml':
        '<Profile><classAccesses><apexClass>SecretClass</apexClass><enabled>true</enabled></classAccesses><custom>true</custom></Profile>',
      'profiles/Q.profile-meta.xml': '<Profile><custom>true</custom></Profile>',
      'workflows/X__c.workflow-meta.xml': workflow('someone@example.com'),
    }).map(([path, text]) => [path, Buffer.from(text)]),
  );

  it('names the elements that differ, says which the table of defaults explains, and shows no value', () => {
    const { log } = collected();
    const defines = (type: string, fullName: string): boolean => type === 'ApexClass' && fullName === 'A';
    const { lines, unexplained } = meaningLines(log, ours, (path) => theirs.get(path) ?? null, defines);
    expect(lines).toEqual([
      'What the files of the fixture project mean, held against the repository (decision records 0103, 0113 and 0117):',
      'The same: 1. The same but for defaults the table of the engine explains: 1. Different only by the user of the outbound message, which the tool of the tests changes on the way: 1. Different only by entries the snapshot reads in part: 1. Different otherwise: 5.',
      'TYPE                     ELEMENT                           CHANGE            FILES  ENTRIES  EXPLAINED  MAY BE A DEFAULT',
      '(text)                   (the whole file)                  another value     2      2        0          0',
      'CustomField              description                       another value     1      1        0          0',
      'CustomField              somethingNew                      the org added     1      1        0          1',
      'CustomField              trackTrending                     the org added     1      1        1          0',
      'Profile                  classAccesses                     the org added     1      1        1          0',
      'Profile                  classAccesses                     the org left out  1      1        0          0',
      'Profile                  description                       the org left out  1      1        0          1',
      'WorkflowOutboundMessage  outboundMessages/integrationUser  another value     1      1        0          0',
      '- classes/B.cls: (text) (the whole file) (another value, 3 lines here and 3 lines from the org, the first that differs is line 2)',
      '- classes/C.cls: (text) (the whole file) (another value, only in white space)',
      '- objects/X__c/fields/B__c.field-meta.xml: CustomField description (another value)',
      '- objects/X__c/fields/C__c.field-meta.xml: CustomField somethingNew (the org added, may be a default)',
      '- profiles/Q.profile-meta.xml: Profile description (the org left out, may be a default)',
    ]);
    expect(unexplained).toBe(5);
    expect(lines.join('\n')).not.toMatch(/secret|maybe|someone|billing-fixture/);
  });

  it('says how a text differs as a whole in numbers alone', () => {
    expect(textShape('<p>\n  secret\n</p>', '<p> secret </p>')).toBe('only in white space');
    expect(textShape('secret\nplans', 'secret\nplans\nmore')).toBe(
      '2 lines here and 3 lines from the org, the first that differs is line 3',
    );
    expect(textShape('secret', 'other')).toBe('1 line here and 1 line from the org, the first that differs is line 1');
    expect(textShape('secret\nplans', '')).toBe(
      '2 lines here and 0 lines from the org, the first that differs is line 1',
    );
    expect(textShape('secret\r\nplans', 'secret\nplans')).toBe('only in white space');
  });

  it('names a user permission an entry of a profile grants, which is a name of Salesforce, and no other name of an entry', () => {
    const { log } = collected();
    const profile = (entries: string): Buffer => Buffer.from(`<Profile><custom>true</custom>${entries}</Profile>`);
    const permission = (name: string): string =>
      `<userPermissions><enabled>true</enabled><name>${name}</name></userPermissions>`;
    const access = `<classAccesses><apexClass>SecretClass</apexClass><enabled>true</enabled></classAccesses>`;
    const path = 'profiles/R.profile-meta.xml';
    const org = profile(`${access}${permission('ApiEnabled')}${permission('Secret-Plans')}${permission('ViewSetup')}`);
    const { lines } = meaningLines(log, new Map([[path, profile(permission('ViewSetup'))]]), (one) =>
      one === path ? org : null,
    );
    // A name that has not the form of a name is not shown, nor the class of an entry of the access to classes.
    expect(lines.slice(2)).toEqual([
      'TYPE     ELEMENT                      CHANGE         FILES  ENTRIES  EXPLAINED  MAY BE A DEFAULT',
      'Profile  classAccesses                the org added  1      1        0          0',
      'Profile  userPermissions              the org added  1      1        0          0',
      'Profile  userPermissions[ApiEnabled]  the org added  1      1        0          0',
      '- profiles/R.profile-meta.xml: Profile classAccesses (the org added); Profile userPermissions[ApiEnabled] (the org added); Profile userPermissions (the org added)',
    ]);
    expect(lines.join('\n')).not.toMatch(/secret/i);
  });
});

describe('the test org held against the fixture project by the comparison of the engine', () => {
  type Component = ComparisonReport['components'][number];
  type Difference = Component['files'][number]['differences'][number];
  const difference = (
    type: string,
    element: string,
    change: Difference['change'],
    first: string | null,
    second: string | null,
    explained = false,
  ): Difference => ({
    type,
    at: element,
    element,
    change,
    first,
    second,
    explained: explained
      ? { kind: 'default', element, source: 'docs/research/phase-0/real-org.md#3', confirmedBy: null }
      : null,
    mayBeDefault: !explained && change === 'added',
  });
  const component = (
    type: string,
    fullName: string,
    change: Component['change'],
    differences: readonly Difference[] = [],
    more: Partial<Pick<Component, 'references' | 'analysed' | 'files' | 'parts'>> = {},
  ): Component => ({
    key: buildKey({ type, fullName }),
    type,
    fullName,
    change,
    files: more.files ?? (differences.length === 0 ? [] : [{ first: 'a', second: 'a', differences }]),
    references: more.references ?? [],
    analysed: more.analysed ?? [],
    parts: more.parts ?? [],
    itself: change === 'added' || change === 'removed' || (change === 'changed' && (more.parts ?? []).length === 0),
    mayBeDefault: false,
  });
  const snapshot = (id: number, kind: 'git' | 'org'): ComparisonReport['first'] => ({
    id,
    source: kind === 'git' ? 'project' : 'test-org',
    kind,
    status: 'complete',
    finishedAt: null,
    orgId: kind === 'git' ? null : '00Dxx0000000001EAA',
    commit: null,
    analysedBy: '0.0.0',
    definitionsFrom: null,
    readErrors: 0,
    readErrorTypes: [],
    analysisErrors: 0,
    filesNotPlaced: 0,
    componentsNotPlaced: 0,
  });
  const counts = (
    type: string,
    more: Partial<ComparisonReport['types'][number]>,
  ): ComparisonReport['types'][number] => ({
    type,
    same: 0,
    sameButForDefaults: 0,
    sameButForReferences: 0,
    changed: 0,
    added: 0,
    removed: 0,
    notRead: 0,
    ...more,
  });
  const report: ComparisonReport = {
    first: snapshot(2, 'git'),
    second: { ...snapshot(1, 'org'), status: 'partial' },
    analysis: 'compared',
    complete: false,
    types: [
      counts('ApexClass', { same: 3, changed: 1, removed: 1 }),
      counts('ApexPage', { notRead: 1 }),
      counts('CustomField', { same: 2, sameButForDefaults: 1, changed: 1 }),
      counts('CustomObject', { same: 1, added: 2 }),
      counts('Profile', { changed: 1 }),
      counts('RecordType', { same: 1, sameButForReferences: 1 }),
      counts('StaticResource', { added: 1 }),
      counts('Workflow', { changed: 1 }),
      counts('WorkflowOutboundMessage', { changed: 1 }),
    ],
    components: [
      component(
        'ApexClass',
        'InvoiceService',
        'changed',
        [difference('', '', 'changed', 'class A {}', 'secret text')],
        {
          references: [
            {
              side: 'second',
              from: buildKey({ type: 'ApexClass', fullName: 'InvoiceService' }),
              to: 'CustomField:secret__c.plan__c',
              kind: 'reads',
              op: null,
            },
            {
              side: 'first',
              from: buildKey({ type: 'ApexClass', fullName: 'InvoiceService' }),
              to: 'CustomField:invoice__c.amount__c',
              kind: 'reads',
              op: null,
            },
          ],
        },
      ),
      component('ApexClass', 'Gone', 'removed'),
      component('CustomField', 'Invoice__c.Amount__c', 'same', [
        difference('CustomField', 'trackTrending', 'added', null, 'false', true),
      ]),
      component('CustomField', 'Invoice__c.Note__c', 'changed', [
        difference('CustomField', 'somethingNew', 'added', null, 'maybe'),
      ]),
      component('CustomObject', 'SecretPlans__c', 'added'),
      component('CustomObject', 'OtherSecret__c', 'added'),
      component('Profile', 'Admin', 'changed', [difference('Profile', 'classAccesses', 'removed', '<x/>', null)]),
      component('RecordType', 'Invoice__c.Credit_Note', 'same', [], {
        references: [
          {
            side: 'second',
            from: buildKey({ type: 'RecordType', fullName: 'Invoice__c.Credit_Note' }),
            to: 'CustomField:secret__c.plan__c',
            kind: 'references',
            op: null,
          },
        ],
      }),
      component('StaticResource', 'Hidden', 'added'),
      // The file that holds the outbound message differs as the message does: only by the user.
      component('Workflow', 'Invoice__c', 'changed', [], {
        parts: [
          { key: buildKey({ type: 'WorkflowOutboundMessage', fullName: 'Invoice__c.Notify' }), change: 'changed' },
        ],
      }),
      component('WorkflowOutboundMessage', 'Invoice__c.Notify', 'changed', [
        difference(
          'WorkflowOutboundMessage',
          'outboundMessages/integrationUser',
          'changed',
          MADE_UP_USER,
          'someone@example.com',
        ),
      ]),
    ],
    notRead: [
      {
        key: buildKey({ type: 'ApexPage', fullName: 'Invoices' }),
        type: 'ApexPage',
        fullName: 'Invoices',
        heldBy: 'first',
        reason: 'notRetrieved',
      },
      {
        key: buildKey({ type: 'CustomTab', fullName: 'Secret' }),
        type: 'CustomTab',
        fullName: 'Secret',
        heldBy: 'second',
        reason: 'readErrors',
      },
    ],
    notCompared: [],
    retrieveDependent: [],
    access: null,
  };

  it('names each component of the fixture project that differs, counts what only the org holds, and shows no value', () => {
    const { log } = collected();
    const named = new Set<string>([
      ...report.components.filter((one) => !/secret|hidden/i.test(one.fullName)).map((one) => one.key),
      buildKey({ type: 'ApexPage', fullName: 'Invoices' }),
    ]);
    const { lines, unexplained, inPart } = comparisonLines(log, report, named);
    expect(lines).toEqual([
      'The test org held against the fixture project, component by component, by the comparison of the engine (decision records 0114 and 0115):',
      'The comparison is not complete: the snapshot of the test org is partial.',
      'What the analyses found is compared too.',
      'Components of the fixture project: 14. The same: 6. The same but for defaults the table of the engine explains: 1. Changed only by the user of the outbound message: 2. Changed only by entries the snapshot reads in part: 1. Changed otherwise: 2. Not in the org: 1. Not read by the org: 1.',
      '- ApexClass InvoiceService: (not XML) (the whole file) (another value); a reference only the org holds: ApexClass:invoiceservice reads (a name of the org that is not shown); a reference only the repository holds: ApexClass:invoiceservice reads CustomField:invoice__c.amount__c',
      '- ApexClass Gone: not in the org',
      '- CustomField Invoice__c.Note__c: CustomField somethingNew (the org added, may be a default)',
      '- ApexPage Invoices: not compared, the org listed it and did not hand it out',
      'Of the same, with references that only one analysis found, which make no difference (decision record 0117): 1.',
      '- RecordType Invoice__c.Credit_Note: a reference only the org holds: RecordType:invoice__c.credit_note references (a name of the org that is not shown)',
      'Components only the org holds: 4, by type: CustomObject 2, CustomTab 1, StaticResource 1.',
    ]);
    expect([unexplained, inPart]).toEqual([4, 1]);
    expect(lines.join('\n')).not.toMatch(/secret|maybe|someone|hidden|plan__c/i);
  });

  it('names a user permission an entry of a profile of the project grants, and no other name of an entry', () => {
    const { log } = collected();
    const clerk = component('Profile', 'Billing_Clerk', 'changed', [
      { ...difference('Profile', 'userPermissions', 'added', null, '<x/>'), at: 'userPermissions[ApiEnabled]' },
      { ...difference('Profile', 'classAccesses', 'added', null, '<x/>'), at: 'classAccesses[SecretClass]' },
      {
        ...difference('Profile', 'userPermissions/enabled', 'changed', 'true', 'false'),
        at: 'userPermissions[ViewSetup]/enabled',
      },
    ]);
    const { lines } = comparisonLines(
      log,
      { ...report, types: [counts('Profile', { changed: 1 })], components: [clerk], notRead: [] },
      new Set([clerk.key]),
    );
    expect(lines.filter((line) => line.startsWith('- '))).toEqual([
      '- Profile Billing_Clerk: Profile userPermissions[ApiEnabled] (the org added, may be a default); Profile classAccesses (the org added, may be a default); Profile userPermissions[ViewSetup]/enabled (another value)',
    ]);
    expect(lines.join('\n')).not.toMatch(/secret/i);
  });

  it('names a user permission only in the three types that hold them, at the root of the file, and only as a name', () => {
    const { log } = collected();
    log.forbid('https://acmeorg.my.salesforce.example');
    const at = (type: string, place: string, element = 'userPermissions'): Difference => ({
      ...difference(type, element, 'removed', '<x/>', null),
      at: place,
    });
    const of = (type: string, fullName: string, differences: readonly Difference[]): Component =>
      component(type, fullName, 'changed', differences);
    const components = [
      // A muting permission set mutes a user permission, and a permission set grants one: both are named.
      of('MutingPermissionSet', 'Invoice_No_Create', [at('MutingPermissionSet', 'userPermissions[ApiEnabled]')]),
      of('PermissionSet', 'Invoice_Viewer', [at('PermissionSet', 'userPermissions[ViewSetup]')]),
      // A group of permission sets holds none, nor does an object: a list of that name there is not shown.
      of('PermissionSetGroup', 'Billing_Team', [at('PermissionSetGroup', 'userPermissions[ApiEnabled]')]),
      of('CustomObject', 'Invoice__c', [at('CustomObject', 'userPermissions[ApiEnabled]')]),
      of('Profile', 'Billing_Clerk', [
        // A place by number, a list below the root, a forbidden word and a bracket in the name are not shown.
        at('Profile', 'userPermissions[2]'),
        at('Profile', 'loginFlows/userPermissions[AcmeSecret]', 'loginFlows/userPermissions'),
        at('Profile', 'userPermissions[Acmeorg]'),
        at('Profile', 'userPermissions[AcmeSecret]/x]/enabled', 'userPermissions/enabled'),
      ]),
    ];
    const { lines } = comparisonLines(
      log,
      {
        ...report,
        types: components.map((one) => counts(one.type, { changed: 1 })),
        components,
        notRead: [],
      },
      new Set(components.map((one) => one.key)),
    );
    expect(lines.filter((line) => line.startsWith('- '))).toEqual([
      '- MutingPermissionSet Invoice_No_Create: MutingPermissionSet userPermissions[ApiEnabled] (the org left out)',
      '- PermissionSet Invoice_Viewer: PermissionSet userPermissions[ViewSetup] (the org left out)',
      '- PermissionSetGroup Billing_Team: PermissionSetGroup userPermissions (the org left out)',
      '- CustomObject Invoice__c: CustomObject userPermissions (the org left out)',
      '- Profile Billing_Clerk: Profile userPermissions (the org left out); Profile loginFlows/userPermissions (the org left out); Profile userPermissions/enabled (the org left out)',
    ]);
    expect(lines.join('\n')).not.toMatch(/secret|acmeorg/i);
  });

  it('counts a user permission the org left out as a difference, not as an entry the snapshot reads in part', () => {
    const { log } = collected();
    const profile = (entries: string): Buffer => Buffer.from(`<Profile><custom>true</custom>${entries}</Profile>`);
    const permission = (name: string, enabled: boolean): string =>
      `<userPermissions><enabled>${String(enabled)}</enabled><name>${name}</name></userPermissions>`;
    const access = `<classAccesses><apexClass>InvoiceService</apexClass><enabled>true</enabled></classAccesses>`;
    const path = 'profiles/R.profile-meta.xml';
    // The org writes the permission as giving nothing, which means the same as no entry, and leaves out the access to
    // a class, which a chunk of the snapshot can leave out.
    const ours = new Map([[path, profile(`${access}${permission('ViewSetup', true)}`)]]);
    const org = profile(permission('ViewSetup', false));
    const { lines, unexplained } = meaningLines(log, ours, (one) => (one === path ? org : null));
    expect(lines.filter((line) => line.startsWith('- '))).toEqual([
      '- profiles/R.profile-meta.xml: Profile userPermissions[ViewSetup] (the org left out)',
    ]);
    expect(unexplained).toBe(1);
  });

  it('names a part or an end the org holds only where it is of the project, and counts what has no key by side', () => {
    const { log } = collected();
    const service = buildKey({ type: 'ApexClass', fullName: 'InvoiceService' });
    const flow = buildKey({ type: 'Flow', fullName: 'Invoice_Flow' });
    const labelKey = buildKey({ type: 'CustomLabel', fullName: 'Overdue' });
    const labels = buildKey({ type: 'CustomLabels', fullName: 'CustomLabels' });
    const other: ComparisonReport = {
      ...report,
      second: snapshot(1, 'org'),
      analysis: 'otherEngines',
      complete: true,
      types: [
        counts('ApexClass', { changed: 2 }),
        counts('CustomLabel', { changed: 1, added: 1 }),
        counts('CustomLabels', { changed: 1 }),
        counts('Flow', { changed: 1 }),
      ],
      components: [
        component('ApexClass', 'InvoiceService', 'changed', [], {
          references: [
            {
              side: 'second',
              from: 'ApexClass:secretclass' as ComponentKey,
              to: 'CustomField:invoice__c.amount__c',
              kind: 'reads',
              op: 'read',
            },
          ],
          analysed: [
            { side: 'first', key: `${service}#method:total()` as ComponentKey },
            { side: 'second', key: `${service}#method:secretplan()` as ComponentKey },
          ],
        }),
        component('ApexClass', 'SecretWidget', 'changed', [], {
          files: [{ first: null, second: 'classes/SecretWidget.cls', differences: [] }],
        }),
        component('CustomLabel', 'Overdue', 'changed', [difference('CustomLabel', 'value', 'changed', 'a', 'b')]),
        component('CustomLabel', 'SecretLabel', 'added'),
        // The file of the labels differs as its labels do, and names a label of the org alone by no name.
        component('CustomLabels', 'CustomLabels', 'changed', [], {
          parts: [
            { key: labelKey, change: 'changed' },
            { key: buildKey({ type: 'CustomLabel', fullName: 'SecretLabel' }), change: 'added' },
          ],
        }),
        component('Flow', 'Invoice_Flow', 'changed', [
          difference('Secret-Type', 'secretElement-x', 'changed', 'a', 'b'),
        ]),
      ],
      notRead: [],
      notCompared: [
        { side: 'first', type: 'ApexClass', fullName: 'Odd' },
        { side: 'second', type: 'ApexClass', fullName: 'SecretOdd' },
      ],
    };
    const named = new Set<string>([service, flow, labelKey, labels, 'CustomField:invoice__c.amount__c']);
    const { lines, unexplained, inPart } = comparisonLines(log, other, named);
    expect(lines).toEqual([
      'The test org held against the fixture project, component by component, by the comparison of the engine (decision records 0114 and 0115):',
      'The comparison is complete.',
      'Only the files are compared: two versions of the engine analysed them.',
      'Components of the fixture project: 5. The same: 0. The same but for defaults the table of the engine explains: 0. Changed only by the user of the outbound message: 0. Changed only by entries the snapshot reads in part: 0. Changed otherwise: 5. Not in the org: 0. Not read by the org: 0.',
      '- ApexClass InvoiceService: a reference only the org holds: (a name of the org that is not shown) reads CustomField:invoice__c.amount__c; a part only the repository holds: ApexClass:invoiceservice#method:total(); a part only the org holds: (a name of the org that is not shown)',
      '- ApexClass (a name that is not shown): a file only the org holds',
      '- CustomLabel Overdue: CustomLabel value (another value)',
      '- CustomLabels CustomLabels: a part inside its file that differs: CustomLabel:overdue; a part inside its file only the org holds: (a name of the org that is not shown)',
      '- Flow Invoice_Flow: (a type that is not shown) (an element that is not shown) (another value)',
      'Components only the org holds: 1, by type: CustomLabel 1.',
      'Components whose name no key can hold, not compared: of the fixture project 1, of the org 1.',
    ]);
    expect([unexplained, inPart]).toEqual([6, 0]);
    expect(lines.join('\n')).not.toMatch(/secret/i);
  });
});

describe('a remark of Salesforce about a retrieve, as it is printed', () => {
  const { log } = collected();
  it('shows the form and the type, and never the name', () => {
    expect(remarkForm(log, "Entity of type 'ApexClass' named 'SecretPlan' cannot be found")).toBe(
      "Entity of type 'ApexClass' named '(a name)' cannot be found",
    );
    expect(remarkForm(log, "Entity of type 'Secret Plan' named 'X' cannot be found")).toBe(
      "Entity of type '(not shown)' named '(a name)' cannot be found",
    );
    expect(remarkForm(log, 'Something else about SecretPlan')).toBe(
      'a remark of a form that is not known. Its everyday words: …',
    );
  });
});

describe('a text that is not ours, in everyday words', () => {
  it('keeps the words of the list, and leaves out names, numbers and what stands in quotes', () => {
    expect(
      everydayWords('Load of metadata from db failed for metadata of type:Report and file name:SECRET_PLANS/Takeover.'),
    ).toBe('Load of metadata from db failed for metadata of … and file …');
    expect(everydayWords("The folder 'All Files' cannot be found in Secret_Plan__c 42 times.")).toBe(
      'The folder … cannot be found in …',
    );
    // A name that is made of everyday words is not taken apart at its underscores.
    expect(everydayWords('Standard_Value_Set is unknown (not found).')).toBe('… is unknown (not found).');
    expect(everydayWords('')).toBe('');
  });

  it('keeps the names it is given, such as the names of metadata types', () => {
    expect(everydayWords('Entity type CustomObject is unknown', new Set(['CustomObject']))).toBe(
      'Entity type CustomObject is unknown',
    );
    expect(everydayWords('Entity type CustomObject is unknown')).toBe('Entity type … is unknown');
    // Only where the word "type" stands before it: a component can have the name of a type.
    expect(everydayWords('Entity Queue named Dashboard cannot be found', new Set(['Queue', 'Dashboard']))).toBe(
      'Entity … named … cannot be found',
    );
  });

  it('leaves out what stands in any kind of quotes or in brackets, and a path with spaces in it', () => {
    expect(everydayWords('The package \u201CManaged Package Settings\u201D is not installed')).toBe(
      'The package … is not installed',
    );
    expect(everydayWords('The folder `Custom Settings` and the file [Error Record] cannot be found')).toBe(
      'The folder … and the file … cannot be found',
    );
    // The apostrophe of a word is no quote: the name in quotes after it stays hidden.
    expect(everydayWords("Can't retrieve 'Custom Settings' because it doesn't exist")).toBe(
      '… retrieve … because it … exist',
    );
    // A quote without a partner ends the text.
    expect(everydayWords('The file "Custom Error Record is unknown')).toBe('The file …');
    expect(
      everydayWords('Could not read /tmp/x/layouts/Account-Custom Error Record Layout.layout-meta.xml as metadata.'),
    ).toBe('Could not read … as metadata.');
    expect(everydayWords('The path C:\\work\\Standard Value Set.txt is invalid')).toBe('The path … is invalid');
  });
});

describe('the place of something that could not be read as metadata', () => {
  it('shows a folder and an ending only if they are words of the source format', () => {
    const { log } = collected();
    expect(placeForm(log, 'reports/SECRET_PLANS/Takeover.report-meta.xml')).toBe(
      'in reports, 2 levels deep, a name that ends in .report-meta.xml',
    );
    expect(placeForm(log, 'documents/Deals/Plan.AcmeTakeover')).toBe(
      'in documents, 2 levels deep, a name that ends in (an ending that is not shown)',
    );
    expect(placeForm(log, 'HiddenNotes/Budget.MergerWithGlobex')).toBe(
      'in (a folder that is not shown), 1 level deep, a name that ends in (an ending that is not shown)',
    );
    expect(placeForm(log, 'Takeover.txt')).toBe(
      'in (a folder that is not shown), 0 levels deep, a name that ends in .txt',
    );
    expect(placeForm(log, '/Takeover')).toBe(
      'in (a folder that is not shown), 1 level deep, a name that ends in (an ending that is not shown)',
    );
  });

  it('shows of a component its type and the form of its name', () => {
    const { log } = collected();
    expect(placeForm(log, 'QuickAction Account.AcmeTakeover')).toBe(
      'a component of the type QuickAction, with a name of the form a.a',
    );
    expect(placeForm(log, 'CustomMetadata Config.Secret Deal')).toBe(
      'a component of the type CustomMetadata, with a name of the form a.a a',
    );
    // A word before a space that is no metadata type is the start of a name.
    expect(placeForm(log, 'Takeover Plans/Budget.txt')).toBe(
      'a component of the type (not shown), with a name of the form a/a.a',
    );
  });
});

describe('what the analysis could not read as XML', () => {
  const bytes = (written: string): Uint8Array => new TextEncoder().encode(written);

  it('says the form of a text, and nothing it holds', () => {
    expect(textForm(null)).toBe('the snapshot holds no file at that path');
    expect(textForm(bytes(''))).toBe('the file is empty');
    expect(textForm(bytes(' \n'))).toBe('the file holds only white space (2 bytes, 2 lines)');
    expect(textForm(bytes('\uFEFF'))).toBe('the file holds only a byte order mark (3 bytes, 1 line)');
    expect(textForm(bytes('\uFEFF \r\n'))).toBe(
      'the file holds only white space, after a byte order mark (6 bytes, 2 lines)',
    );
    expect(textForm(new Uint8Array([0xff, 0xfe, 0x3c, 0x00]))).toBe(
      'the file starts with a byte order mark of UTF-16 or UTF-32 (4 bytes, 1 line)',
    );
    expect(textForm(bytes('(hidden)'))).toBe('the file holds only "(hidden)" (8 bytes, 1 line)');
    expect(textForm(bytes('\uFEFF(hidden)\r\n'))).toBe(
      'the file holds only "(hidden)", after a byte order mark (13 bytes, 2 lines)',
    );
    expect(textForm(bytes('<?xml version="1.0"?>\n<Hamper__c>'))).toBe(
      'the file starts with the declaration of XML (33 bytes, 2 lines)',
    );
    // Where the reader of XML refuses a declaration that does not stand at the start, and an instruction that is none.
    expect(textForm(bytes(' <?xml version="1.0"?><Hamper__c/>'))).toBe(
      'the file starts with the declaration of XML, after white space (34 bytes, 1 line)',
    );
    expect(textForm(bytes('<?xml-stylesheet href="x"?><Hamper__c/>'))).toBe(
      'the file starts with "<" (39 bytes, 1 line)',
    );
    expect(textForm(bytes('\uFEFF\uFEFF<Hamper__c/>'))).toBe(
      'the file starts with a character that is not "<", which XML does not take for white space, and holds a "<", after a byte order mark (18 bytes, 1 line)',
    );
    expect(textForm(bytes('\u00A0<?xml version="1.0"?>'))).toBe(
      'the file starts with a character that is not "<", which XML does not take for white space, and holds a "<" (23 bytes, 1 line)',
    );
    expect(textForm(bytes('<Hamper__c>'))).toBe('the file starts with "<" (11 bytes, 1 line)');
    expect(textForm(bytes('Hamper__c <b>'))).toBe(
      'the file starts with a character that is not "<", and holds a "<" (13 bytes, 1 line)',
    );
    expect(textForm(bytes('export default Hamper__c;'))).toBe(
      'the file starts with a character that is not "<", and holds no "<" (25 bytes, 1 line)',
    );
  });

  it('counts each file by where it lies, where the reader stopped, why in everyday words and its form', () => {
    const { log, text } = collected();
    const files = new Map([
      ['lwc/satchelCard/satchelCard.js-meta.xml', bytes('(hidden)')],
      ['lwc/satchelCase/satchelCase.js-meta.xml', bytes('(hidden)')],
      ['objects/Hamper__c/Hamper__c.object-meta.xml', bytes('<?xml version="1.0"?>\n<CustomObject>')],
    ]);
    const refusal = (path: string, said: string, line: number | null, column: number | null) => ({
      code: 'XML_MALFORMED',
      message: `${path}: ${said}`,
      details: { path, line, column },
    });
    const lines = notXmlLines(
      log,
      [
        refusal('lwc/satchelCard/satchelCard.js-meta.xml', 'Text stands before the first element.', 1, 1),
        refusal('lwc/satchelCase/satchelCase.js-meta.xml', 'Text stands before the first element.', 1, 1),
        refusal(
          'objects/Hamper__c/Hamper__c.object-meta.xml',
          'The file ends before the element "CustomObject" is closed.',
          2,
          15,
        ),
        refusal('lwc/satchelGone/satchelGone.js-meta.xml', 'The file has no element.', null, null),
      ],
      (path) => files.get(path) ?? null,
      new Set(['CustomObject']),
    );
    expect(lines).toEqual([
      'What the analysis could not read as XML:',
      '- 2 times: XML_MALFORMED in lwc, 2 levels deep, a name that ends in .js-meta.xml, line 1, column 1. In everyday words: … before the … element. Its text: the file holds only "(hidden)" (8 bytes, 1 line).',
      '- 1 time: XML_MALFORMED in lwc, 2 levels deep, a name that ends in .js-meta.xml, no line. In everyday words: The file has no element. Its text: the snapshot holds no file at that path.',
      '- 1 time: XML_MALFORMED in objects, 2 levels deep, a name that ends in .object-meta.xml, line 2, column 15. In everyday words: The file … before the element … is …. Its text: the file starts with the declaration of XML (36 bytes, 2 lines).',
    ]);
    for (const line of lines) log.say(line);
    expect(text()).not.toMatch(/satchel|Hamper/i);
    expect(notXmlLines(log, [], () => null, new Set())).toEqual([]);
  });

  it('shows each code of the reader, no name of a path with spaces, and a message that does not start with the path as none', () => {
    const { log, text } = collected();
    const path = 'objects/Hamper Satchel/Hamper Satchel.object-meta.xml';
    const lines = notXmlLines(
      log,
      [
        {
          code: 'XML_NOT_UTF8',
          message: `${path}: The file is not UTF-8 at the bytes after ${path}.`,
          details: { path, line: 3, column: 7 },
        },
        {
          code: 'XML_UNSUPPORTED',
          message: 'A document type declaration of Hamper Satchel.',
          details: { path, line: 1, column: 1 },
        },
      ],
      () => bytes('<?xml version="1.0"?>\r\n<CustomObject>\r\n\u00FF'),
      new Set(['CustomObject']),
    );
    expect(lines).toEqual([
      'What the analysis could not read as XML:',
      '- 1 time: XML_NOT_UTF8 in objects, 2 levels deep, a name that ends in .object-meta.xml, line 3, column 7. In everyday words: The file is not … at the … after …. Its text: the file starts with the declaration of XML (41 bytes, 3 lines).',
      '- 1 time: XML_UNSUPPORTED in objects, 2 levels deep, a name that ends in .object-meta.xml, line 1, column 1. In everyday words: (none). Its text: the file starts with the declaration of XML (41 bytes, 3 lines).',
    ]);
    for (const line of lines) log.say(line);
    expect(text()).not.toMatch(/satchel|Hamper/i);
  });

  it('shows at most as many forms as it shows missing components, and counts the files of the others', () => {
    const { log } = collected();
    const refusals = Array.from({ length: 23 }, (_, at) => ({
      code: 'XML_MALFORMED',
      message: `lwc/c${'c'.repeat(at)}/c${'c'.repeat(at)}.js-meta.xml: Text stands before the first element.`,
      details: { path: `lwc/c${'c'.repeat(at)}/c${'c'.repeat(at)}.js-meta.xml`, line: 1, column: 1 },
    }));
    // Each file has a size of its own, so each is a form of its own.
    const lines = notXmlLines(log, refusals, (path) => bytes('x'.repeat(path.length)), new Set());
    expect(lines).toHaveLength(22);
    expect(lines.at(-1)).toBe('- and 3 files more, in other forms.');
  });
});

describe('the form of a name', () => {
  it('says how a name is built and nothing of the name', () => {
    expect(nameForm('SecretPlan')).toBe('a');
    expect(nameForm('Account.Secret_Plan')).toBe('a.a');
    expect(nameForm('unfiled$public/Takeover_2026')).toBe('unfiled$public/a');
    expect(nameForm('SECRET_PLANS/Take%2Eover')).toBe('a/a%a');
    expect(nameForm('Übernahme-Plan (alt)')).toBe('?a-a (a)');
    expect(nameForm('a.b.c.d.e.f.g.h.i.j.k.l.m.n.o.p.q.r.s.t.u.v.w.x.y.z')).toBe(
      'a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.…',
    );
  });
});

describe('where a name stands in the code of a class', () => {
  it('counts the name as a word of its own, before a dot, in quotes, in a comment and after FROM', () => {
    const code = [
      '/* Secret_Plan__c and',
      '   secret_plan__c in a block */ Integer n = 1; /* Secret_Plan__c */ Secret_Plan__c plan;',
      "String kind = 'Secret_Plan__c'; // Secret_Plan__c",
      'Id one = Secret_Plan__c.SObjectType.getDescribe().getKeyPrefix();',
      "List<SObject> all = Database.query('SELECT Id FROM Secret_Plan__c');",
      'List<Secret_Plan__c> some = [SELECT Id from  Secret_Plan__c];',
      'My_Secret_Plan__c other; Secret_Plan__cs more; Secret_Plan__c_x most;',
    ].join('\n');
    expect(namePlaces(code, 'secret_plan__c')).toEqual({
      word: 10,
      beforeDot: 1,
      inQuotes: 2,
      inComments: 4,
      afterFrom: 2,
    });
    expect(namePlaces(code, '')).toEqual({ word: 0, beforeDot: 0, inQuotes: 0, inComments: 0, afterFrom: 0 });
  });

  it('tells quotes and comments apart where one holds the marks of the other', () => {
    const at = (code: string): { inQuotes: number; inComments: number; afterFrom: number } => {
      const { inQuotes, inComments, afterFrom } = namePlaces(code, 'invoice__c');
      return { inQuotes, inComments, afterFrom };
    };
    const none = { inQuotes: 0, inComments: 0, afterFrom: 0 };
    // The marks of a comment in a text, and of a block comment after the marks of a line comment.
    expect(at("@RestResource(urlMapping='/invoices/*')\nglobal class X {\n Invoice__c i;")).toEqual(none);
    expect(at("req.setEndpoint('https://example.com'); Invoice__c x;")).toEqual(none);
    expect(at('// see /* below\nInvoice__c i;')).toEqual(none);
    // A quote in a comment, an escaped quote in a text, and `/*/`, which opens a comment and does not close it.
    expect(at("// don't touch Invoice__c")).toEqual({ ...none, inComments: 1 });
    expect(at("/* the owner's Invoice__c */")).toEqual({ ...none, inComments: 1 });
    expect(at("String s = 'it\\'s'; Invoice__c x;")).toEqual(none);
    expect(at("String s = 'it\\'s Invoice__c';")).toEqual({ ...none, inQuotes: 1 });
    expect(at('/*/ Invoice__c */')).toEqual({ ...none, inComments: 1 });
    // A text ends with its line, and `FROM` counts on the line before.
    expect(at("String s = 'open\nInvoice__c x;")).toEqual(none);
    expect(at('[SELECT Id FROM\n    Invoice__c]')).toEqual({ ...none, afterFrom: 1 });
    expect(at('[SELECT Id, DateFrom Invoice__c]')).toEqual(none);
  });
});

describe('the descriptions of the objects, as they are printed', () => {
  const field = (
    name: string,
    type = 'string',
    referenceTo: string[] = [],
    relationshipName: string | null = null,
  ) => ({
    name,
    type,
    referenceTo,
    relationshipName,
  });
  /** What the mock org writes for two objects: a lookup of one to the other, and its child relationship. */
  const expected = new Map<string, Record<string, unknown>>([
    [
      'Parcel__c',
      {
        name: 'Parcel__c',
        fields: [
          field('Id', 'id'),
          field('Weight__c', 'double'),
          field('Depot__c', 'reference', ['Depot__c'], 'Depot__r'),
        ],
        childRelationships: [],
      },
    ],
    [
      'Depot__c',
      {
        name: 'Depot__c',
        fields: [field('Id', 'id'), field('Code__c')],
        childRelationships: [{ relationshipName: 'Parcels__r', childSObject: 'Parcel__c', field: 'Depot__c' }],
      },
    ],
  ]);
  const withFile = new Set(['Parcel__c.Weight__c', 'Parcel__c.Depot__c', 'Depot__c.Code__c']);
  const report = {
    state: 'partial' as const,
    startedAt: '2026-02-01T08:29:58.500Z',
    readAt: '2026-02-01T08:30:00.000Z',
    requests: 3,
    asked: 3,
    described: 1,
    unknown: 1,
    failed: 1,
    code: 'TIMEOUT',
    list: null,
  };

  it('names what differs from the mock org with the names this repository holds, and counts what only the org has', () => {
    const { log } = collected();
    const said = descriptionLines(
      log,
      report,
      [
        {
          name: 'Parcel__c',
          fields: [
            field('Id', 'id'),
            // Of another type, pointing at an object no file names and under a relationship of another name.
            field('Depot__c', 'reference', ['Secret_Depot__c'], 'Secret__r'),
            // What only the org has is counted, and not named.
            field('Secret_Field__c'),
          ],
          childRelationships: [{ relationshipName: 'Secret_Children__r', childSObject: 'Secret__c', field: 'X__c' }],
        },
      ],
      expected,
      withFile,
    );
    expect(said.lines).toEqual([
      '',
      DESCRIPTIONS_HEADING,
      'Objects asked for: 3, with 3 requests, in 1.5 s. Described: 1. Not known to the org: 1. No description for another reason: 1 (TIMEOUT).',
      'Fields in the descriptions: 3. Lookups: 1, of which to more than one object: 0. Child relationships with a name: 1.',
      'Objects of the fixture project: 2. Described: 1 (not: Depot__c).',
      'Fields of the fixture project with a file, of the objects that are described: 2. In the descriptions: 1.',
      '- Parcel__c.Weight__c: not in the description',
      'Fields the mock org of the tests writes for the purpose (those of every object of its kind, and standard fields of Account and User): 1. In the descriptions: 1.',
      'Fields whose type, objects or relationship differ from what the mock org writes: 1.',
      '- Parcel__c.Depot__c: points at Depot__c here, at an object of another name in the org; relationship Depot__r here, another name in the org',
      'Child relationships the mock org writes: 0. In the descriptions as written: 0.',
    ]);
    expect(said.verdict).toBe('fields missing');
    expect(said.lines.join('\n')).not.toMatch(/Secret/);
  });

  it('says what is missing of a type and of a child relationship, and fails where no object of the project is described', () => {
    const { log } = collected();
    const depot = {
      name: 'Depot__c',
      // A type the org gives that is no name is not shown.
      fields: [field('Id', 'id'), field('Code__c', 'not a type')],
      childRelationships: [],
    };
    const said = descriptionLines(log, report, [depot], expected, withFile);
    expect(said.lines.slice(2, 4)).toEqual([
      'Objects asked for: 3, with 3 requests, in 1.5 s. Described: 1. Not known to the org: 1. No description for another reason: 1 (TIMEOUT).',
      'Fields in the descriptions: 2. Lookups: 0, of which to more than one object: 0. Child relationships with a name: 0.',
    ]);
    expect(said.lines.slice(-4)).toEqual([
      'Fields whose type, objects or relationship differ from what the mock org writes: 1.',
      '- Depot__c.Code__c: type string here, a type that is not shown in the org',
      'Child relationships the mock org writes: 1. In the descriptions as written: 0.',
      '- Depot__c.Parcels__r (Parcel__c.Depot__c): not in the description',
    ]);
    expect(said.verdict).toBe('ok');

    expect(descriptionLines(log, report, [], expected, withFile).verdict).toBe('none');
    expect(descriptionLines(log, null, [], expected, withFile)).toEqual({
      lines: [
        '',
        DESCRIPTIONS_HEADING,
        'The snapshot holds no reading of the descriptions: the org was not asked for them.',
      ],
      verdict: 'none',
    });
  });
});

describe('the lines about the list of the objects of the org', () => {
  const list = {
    state: 'whole' as const,
    startedAt: '2026-02-01T08:30:00.000Z',
    readAt: '2026-02-01T08:30:00.400Z',
    requests: 1,
    objects: 4,
    code: null,
  };

  it('names the objects of the mock org the org does not list, and counts what only the org lists', () => {
    const { log } = collected();
    const said = objectListLines(
      log,
      list,
      ['Account', 'Parcel__c', 'Secret__c', 'Secret_Two__c'],
      ['Parcel__c', 'Depot__c', 'Account'],
    );
    expect(said.lines).toEqual([
      '',
      OBJECT_LIST_HEADING,
      'Objects listed: 4, with 1 request, in 0.4 s.',
      'Objects the mock org of the tests lists (those of the fixture project, and those their lookups and child relationships name): 3. On the list of the org: 2.',
      '- Depot__c: not on the list',
      'Objects only the org lists: 2.',
      'The list holds the type of the rows of a query with an aggregate function, which the analysis takes for no object: no.',
    ]);
    expect(said.verdict).toBe('objects missing');
    expect(said.lines.join('\n')).not.toMatch(/Secret/);
    // The test org lists `AggregateResult`, as what run 58 printed suggests (decision record 0172). The step says whether
    // it does, without the name.
    const aggregate = objectListLines(log, list, ['Account', 'Parcel__c', 'AggregateResult'], ['Parcel__c', 'Account']);
    expect(aggregate.lines.at(-1)).toBe(
      'The list holds the type of the rows of a query with an aggregate function, which the analysis takes for no object: yes.',
    );
    expect(aggregate.lines.join('\n')).not.toMatch(/AggregateResult/i);
    expect(objectListLines(log, list, ['Account', 'Depot__c', 'Parcel__c'], ['Parcel__c', 'Depot__c']).verdict).toBe(
      'ok',
    );
  });

  it('says why there is no list, and shows a code only where it has the form of one', () => {
    const { log } = collected();
    const none = { ...list, state: 'none' as const, requests: 3, objects: 0, code: 'TIMEOUT' };
    expect(objectListLines(log, none, [], ['Parcel__c'])).toEqual({
      lines: ['', OBJECT_LIST_HEADING, 'The org gave no list of its objects (TIMEOUT), with 3 requests, in 0.4 s.'],
      verdict: 'none',
    });
    expect(objectListLines(log, { ...none, code: 'a secret message' }, [], []).lines.at(-1)).toBe(
      'The org gave no list of its objects (a code that is not shown), with 3 requests, in 0.4 s.',
    );
    expect(objectListLines(log, null, [], [])).toEqual({
      lines: ['', OBJECT_LIST_HEADING, 'The snapshot holds no list of the objects: the org was not asked for it.'],
      verdict: 'none',
    });
  });
});

describe('the condition of a query of the Dependency API, as it is printed', () => {
  const address = (where: string, object = 'MetadataComponentDependency'): string => {
    const soql = `SELECT MetadataComponentId, RefMetadataComponentId FROM ${object}${where === '' ? '' : ` WHERE ${where}`}`;
    return `/services/data/v66.0/tooling/query?q=${encodeURIComponent(soql)}`;
  };
  const form = (where: string, log: PublicLog = publicLog(() => undefined)): string =>
    conditionForm(log, address(where));

  it('shows the names of metadata types, and the number of ids in the place of the ids', () => {
    expect(form('')).toBe('no condition');
    expect(form("MetadataComponentType = 'Layout'")).toBe('MetadataComponentType = Layout');
    expect(form("MetadataComponentType NOT IN ('ApexClass', 'Flow')")).toBe(
      'MetadataComponentType NOT IN (ApexClass, Flow)',
    );
    expect(
      form(
        "MetadataComponentType = 'Layout' AND RefMetadataComponentType = 'CustomField' AND MetadataComponentId NOT IN ('00h000000000001AAA', '00h000000000002AAA')",
      ),
    ).toBe(
      'MetadataComponentType = Layout AND RefMetadataComponentType = CustomField AND MetadataComponentId NOT IN (2 ids)',
    );
    expect(form("MetadataComponentType = 'ApexClass' AND MetadataComponentId IN ('01p000000000001AAA')")).toBe(
      'MetadataComponentType = ApexClass AND MetadataComponentId IN (1 id)',
    );
  });

  it('shows a type only where its name has the form of a metadata type and is no word of the login', () => {
    // The type of a row about a record of a custom metadata type is the name of that type, a name of the org.
    expect(form("MetadataComponentType = 'Acme_Rule__mdt'")).toBe('MetadataComponentType = (a type that is not shown)');
    expect(form("RefMetadataComponentType IN ('CustomField', 'Acme_Rule__mdt')")).toBe(
      'RefMetadataComponentType IN (CustomField, (a type that is not shown))',
    );
    // The form is all that is checked: a name of letters and digits is shown, as it is for the types of rows.
    expect(form("MetadataComponentType = 'AcmeRule'")).toBe('MetadataComponentType = AcmeRule');
    const log = publicLog(() => undefined);
    log.forbid('https://acmerule.my.salesforce.example');
    expect(form("MetadataComponentType = 'AcmeRule'", log)).toBe('MetadataComponentType = (a type that is not shown)');
  });

  it('shows nothing of a condition in another form', () => {
    expect(form("MetadataComponentName = 'Acme_Secret'")).toBe('(a condition that is not shown)');
    expect(form("MetadataComponentType = 'Layout' AND MetadataComponentName LIKE 'Acme%'")).toBe(
      'MetadataComponentType = Layout AND (a condition that is not shown)',
    );
    // A value in quotes after a list is no type of the list.
    expect(form("RefMetadataComponentType IN ('CustomField') OR MetadataComponentName IN ('AcmeSecret')")).toBe(
      '(a condition that is not shown)',
    );
    expect(form("MetadataComponentType = 'Layout' OR MetadataComponentName = 'AcmeSecret'")).toBe(
      '(a condition that is not shown)',
    );
    expect(form("MetadataComponentId IN ('00h000000000001AAA') LIMIT 5")).toBe('(a condition that is not shown)');
  });

  it('shows nothing of a request that is no query of the reader', () => {
    const log = publicLog(() => undefined);
    // The next page of an answer has an address without a query.
    expect(conditionForm(log, '/services/data/v66.0/tooling/query/01gAcme00000001AAA-2000')).toBe(
      '(the next page of an answer)',
    );
    expect(conditionForm(log, '/services/data/v66.0/tooling/sobjects/AcmeSecret')).toBe(
      '(a request that is not shown)',
    );
    expect(conditionForm(log, address("Name = 'AcmeSecret'", 'ApexClass'))).toBe('(a request that is not shown)');
    expect(conditionForm(log, '/services/data/v66.0/tooling/query?q=AcmeSecret')).toBe('(a request that is not shown)');
    expect(conditionForm(log, 'http://[')).toBe('(a request that is not shown)');
  });

  describe('the lines about requests that failed', () => {
    const refusedWith = (code: string | null): MetadataRequestError =>
      new MetadataRequestError('refused', code, 'A message of Salesforce about AcmeSecret.');
    const perComponent = (ids: readonly string[]): string =>
      address(
        `MetadataComponentType = 'Layout' AND RefMetadataComponentType = 'CustomField' AND MetadataComponentId IN (${ids.map((id) => `'${id}'`).join(', ')})`,
      );

    it('says nothing when no request failed', () => {
      expect(
        failedRequestLines(
          publicLog(() => undefined),
          [],
        ),
      ).toEqual([]);
    });

    it('counts the different queries of a form and the requests they were, in a fixed order', () => {
      const again = address("MetadataComponentType = 'WorkflowRule'");
      const lines = failedRequestLines(
        publicLog(() => undefined),
        [
          // One query that was sent three times.
          { url: again, error: new MetadataRequestError('unreachable', 'HTTP_503', 'The org could not be reached.') },
          { url: again, error: new MetadataRequestError('unreachable', 'HTTP_503', 'The org could not be reached.') },
          { url: again, error: new MetadataRequestError('unreachable', 'HTTP_503', 'The org could not be reached.') },
          // Two queries of one form: other ids, as many of them.
          { url: perComponent(['00h000000000001AAA', '00h000000000002AAA']), error: refusedWith('MALFORMED_QUERY') },
          { url: perComponent(['00h000000000003AAA', '00h000000000004AAA']), error: refusedWith('MALFORMED_QUERY') },
          // The same form with another code is a line of its own, and so is a failure without a code.
          { url: perComponent(['00h000000000005AAA', '00h000000000006AAA']), error: refusedWith('INVALID_TYPE') },
          { url: address(''), error: refusedWith(null) },
          { url: address(''), error: new Error('A message of a library about AcmeSecret.') },
        ],
      );
      expect(lines).toEqual([
        'Requests of this reading that failed: 8, for 5 different queries. A request that was answered when it was sent again is among them. By the condition of the query, with the number of ids in the place of the ids, and the code of the failure:',
        '- MetadataComponentType = Layout AND RefMetadataComponentType = CustomField AND MetadataComponentId IN (2 ids): INVALID_TYPE. Queries: 1. Requests: 1.',
        '- MetadataComponentType = Layout AND RefMetadataComponentType = CustomField AND MetadataComponentId IN (2 ids): MALFORMED_QUERY. Queries: 2. Requests: 2.',
        '- MetadataComponentType = WorkflowRule: HTTP_503. Queries: 1. Requests: 3.',
        '- no condition: a code that is not shown. Queries: 1. Requests: 2.',
      ]);
      // No id, and no word of a message.
      expect(lines.join('\n')).not.toMatch(/00h0|AcmeSecret|message/);
    });

    it('counts rows by the types of their two ends, and shows no type that is a name of the org', () => {
      const end = (type: string): DependencyRow['from'] => ({
        type,
        id: '00h000000000001AAA',
        name: 'Acme',
        namespace: null,
      });
      const row = (from: string, to: string): DependencyRow => ({ from: end(from), to: end(to) });
      expect(
        rowsByTypes(
          publicLog(() => undefined),
          [
            row('Layout', 'CustomField'),
            row('CustomApplication', 'FlexiPage'),
            row('Layout', 'CustomField'),
            row('Acme_Rule__mdt', 'CustomObject'),
            row('Other_Rule__mdt', 'CustomObject'),
          ],
        ),
      ).toBe('(a type that is not shown) to CustomObject 2, CustomApplication to FlexiPage 1, Layout to CustomField 2');
    });

    it('lists at most 40 forms and says how many more there are', () => {
      const failures = Array.from({ length: 43 }, (_, index) => ({
        url: perComponent(Array.from({ length: index + 1 }, (_ignored, id) => `00h${String(id).padStart(12, '0')}AAA`)),
        error: refusedWith('MALFORMED_QUERY'),
      }));
      const lines = failedRequestLines(
        publicLog(() => undefined),
        failures,
      );
      expect(lines).toHaveLength(42);
      expect(lines[0]).toMatch(/^Requests of this reading that failed: 43, for 43 different queries\. /);
      expect(lines.at(-1)).toBe('- and 3 more forms of a condition.');
    });
  });
});

describe('what is said about components that are missing', () => {
  const { log } = collected();
  const item = (type: string, fullName: string, listed: boolean, retrieved: boolean, more: object = {}) => ({
    type,
    fullName,
    listed,
    retrieved,
    namespacePrefix: null,
    manageableState: null,
    ...more,
  });

  it('says nothing when everything the org listed came back and nothing else', () => {
    expect(missingLines(log, [item('ApexClass', 'SecretPlan', true, true)])).toEqual([]);
  });

  it('says how many are missing, how their names are built, and whether what they belong to came back', () => {
    const lines = missingLines(log, [
      item('CustomObject', 'Account', true, true),
      item('CustomObject', 'Secret_Plan__c', true, false),
      item('ListView', 'Account.Secret_View', true, false),
      item('ListView', 'Secret_Plan__c.All', true, false),
      item('ListView', 'Takeover.All', true, false),
      item('ListView', 'Account.Kept', true, true),
      item('ReportFolder', 'SECRET_PLANS', true, true),
      item('Report', 'SECRET_PLANS/Takeover', true, false),
      item('Report', 'unfiled$public/Takeover', true, false),
      item('Report', 'hidden_notes/Takeover', true, false, { namespacePrefix: 'sp', manageableState: 'installed' }),
    ]);
    expect(lines).toEqual([
      '',
      'Components the org listed and did not hand out, by type. A name is shown as its form only: "a" stands for letters, digits and underscores.',
      '- CustomObject: 1 of 2 did not come back. Forms of the names: a (1). By how the name ends: ends in __c (1).',
      '- ListView: 3 of 4 did not come back. Forms of the names: a.a (3). What stands before the dot, as CustomObject: came back (1), did not come back (1), is not in the list (1). Not in the list: 1 object, by how the name ends: no ending of a custom object (1).',
      '- Report: 3 of 3 did not come back. Of a package: 1. State: none (2), installed (1). Forms of the names: a/a (2), unfiled$public/a (1). The folder before the slash, as ReportFolder: came back (1), is not in the list (1), is the folder of unfiled items (1).',
    ]);
    for (const name of ['Secret', 'SECRET', 'Takeover', 'hidden', 'Kept']) expect(lines.join('\n')).not.toContain(name);
  });

  it('says when a component came back under a name that is nearly the one the org listed', () => {
    const lines = missingLines(log, [
      item('RecordType', 'Account.Secret_Plan', true, false),
      item('RecordType', 'account.secret_plan', false, true),
      item('Report', 'SECRET_PLANS/Take%2Eover', true, false),
      item('Report', 'SECRET_PLANS/Take.over', false, true),
      item('LightningComponentBundle', 'sp__takeover', true, false),
      item('LightningComponentBundle', 'takeover', false, true),
      item('CustomField', 'Account.Secret_Plan__c', true, false),
      item('CustomField', 'Person.Secret_Plan__c', false, true),
      item('CustomField', 'Account.Other__c', true, false),
    ]);
    expect(lines).toEqual([
      '',
      'Components the org listed and did not hand out, by type. A name is shown as its form only: "a" stands for letters, digits and underscores.',
      '- CustomField: 2 of 2 did not come back. Forms of the names: a.a (2). What stands before the dot, as CustomObject: is not in the list (2). Not in the list: 1 object, by how the name ends: no ending of a custom object (1). Came back, not listed, under a name that differs in what stands before its last dot or slash (1).',
      '- LightningComponentBundle: 1 of 1 did not come back. Forms of the names: a (1). Came back, not listed, under a name that differs only in the prefix of a package (1).',
      '- RecordType: 1 of 1 did not come back. Forms of the names: a.a (1). What stands before the dot, as CustomObject: is not in the list (1). Not in the list: 1 object, by how the name ends: no ending of a custom object (1). Came back, not listed, under a name that differs only in upper and lower case (1).',
      '- Report: 1 of 1 did not come back. Forms of the names: a/a%a (1). The folder before the slash, as ReportFolder: is not in the list (1). Came back, not listed, under a name that differs only in how a character is encoded (1).',
      '',
      'Components the org handed out and had not listed, by type:',
      '- CustomField: 1. Forms of the names: a.a (1). What stands before the dot, as CustomObject: is not in the list (1). Not in the list: 1 object, by how the name ends: no ending of a custom object (1).',
      '- LightningComponentBundle: 1. Forms of the names: a (1).',
      '- RecordType: 1. Forms of the names: a.a (1). What stands before the dot, as CustomObject: is not in the list (1). Not in the list: 1 object, by how the name ends: no ending of a custom object (1).',
      '- Report: 1. Forms of the names: a/a.a (1). The folder before the slash, as ReportFolder: is not in the list (1).',
    ]);
  });

  it('says of how many Salesforce remarked that it cannot find them, and what kind of object a name is of', () => {
    const cannot = (type: string, name: string): string => `Entity of type '${type}' named '${name}' cannot be found`;
    const lines = missingLines(
      log,
      [
        item('CustomObject', 'Account', true, true),
        item('CustomObject', 'SecretPlan', true, false),
        item('CustomObject', 'Secret_Plan__x', true, false),
        item('CustomObject', 'Secret_Plan__zz', true, false),
        item('CustomField', 'Takeover.Secret__c', true, false),
        item('CustomField', 'Takeover.Other__c', true, false),
        item('RecordType', 'Hidden__c.Secret', true, false),
        // A short name after a prefix looks like the ending of a custom object. The prefix the org states decides.
        item('LightningComponentBundle', 'sp__plan', true, false, { namespacePrefix: 'sp' }),
        item('LightningComponentBundle', 'plan', false, true),
      ],
      [
        cannot('CustomObject', 'SecretPlan'),
        cannot('CustomObject', 'Takeover'),
        cannot('CustomObject', 'Account'),
        cannot('InstalledPackage', 'sp'),
        'Something else Salesforce said about Takeover',
      ],
    );
    expect(lines).toEqual([
      '',
      'Components the org listed and did not hand out, by type. A name is shown as its form only: "a" stands for letters, digits and underscores.',
      '- CustomField: 2 of 2 did not come back. Forms of the names: a.a (2). What stands before the dot, as CustomObject: is not in the list (2). Not in the list: 1 object, by how the name ends: no ending of a custom object (1). Salesforce remarked of 1 of them that it cannot be found.',
      '- CustomObject: 3 of 4 did not come back. Forms of the names: a (3). By how the name ends: an ending that is not shown (1), ends in __x (1), no ending of a custom object (1). Salesforce remarked of 1 that it cannot be found.',
      '- LightningComponentBundle: 1 of 1 did not come back. Of a package: 1. Forms of the names: a (1). Came back, not listed, under a name that differs only in the prefix of its package (1).',
      '- RecordType: 1 of 1 did not come back. Forms of the names: a.a (1). What stands before the dot, as CustomObject: is not in the list (1). Not in the list: 1 object, by how the name ends: ends in __c (1). Salesforce remarked of 0 of them that it cannot be found.',
      '',
      'Components the org handed out and had not listed, by type:',
      '- LightningComponentBundle: 1. Forms of the names: a (1).',
      '',
      'Other names Salesforce remarked it cannot find, by type: CustomObject, a component that came back all the same (1), InstalledPackage, a name the org did not list (1).',
    ]);
    for (const name of ['Secret', 'Takeover', 'Hidden', 'plan', 'zz']) expect(lines.join('\n')).not.toContain(name);
    expect(['Account', 'Invoice__c', 'A__mdt', 'A_b__Share', 'ns__Thing', 'ns__Thing__c'].map(objectKind)).toEqual([
      'no ending of a custom object',
      'ends in __c',
      'ends in __mdt',
      // An ending no kind of custom object has is part of a name the org chose.
      'an ending that is not shown',
      'an ending that is not shown',
      'ends in __c',
    ]);
  });

  it('says how many missing components a remark of another form names, and shows the remark without the name', () => {
    const lines = missingLines(
      log,
      [
        item('CustomObject', 'SecretPlan', true, false),
        item('CustomObject', 'Takeover', true, false),
        item('CustomObject', 'Plan', true, false),
        // Names that are everyday words, which a remark is shown with.
        item('CustomObject', 'User', true, false),
        item('CustomObject', 'Settings', true, false),
        item('CustomField', 'Hidden.Secret__c', true, false),
        // A name with signs that mean something in a pattern.
        item('Layout', 'Merger-Big (new) $1 Layout', true, false),
      ],
      [
        'Unable to retrieve Merger-Big (new) $1 Layout',
        'You do not have the proper permissions to access SecretPlan.',
        'You do not have the proper permissions to access Takeover.',
        'Not a CustomObject type: Takeover',
        // The name of a field is not the name of its object, and a name inside a longer one is not that name.
        'You do not have the proper permissions to access Hidden.',
        'You do not have the proper permissions to access Hidden.Secret__c_2.',
        'You do not have the proper permissions to access MasterPlan and Plans.',
        // A name with a dot before or after it is one side of another name, and a letter of any script is a letter.
        'You do not have the proper permissions to access Plan.Secret__c, My.Plan and Planä.',
        'You do not have the proper permissions to access User.',
        'Unable to retrieve Settings',
        'Unable to retrieve Hidden.Secret__c.',
        "Entity of type 'CustomObject' named 'Plan' cannot be found",
      ],
    );
    // The remarks as they are shown elsewhere in the log, with a name that is an everyday word.
    expect(everydayWords('You do not have the proper permissions to access User.')).toContain('User');
    expect(everydayWords('Unable to retrieve Settings')).toContain('Settings');
    expect(lines).toEqual([
      '',
      'Components the org listed and did not hand out, by type. A name is shown as its form only: "a" stands for letters, digits and underscores.',
      '- CustomField: 1 of 1 did not come back. Forms of the names: a.a (1). What stands before the dot, as CustomObject: is not in the list (1). Not in the list: 1 object, by how the name ends: no ending of a custom object (1). Salesforce remarked of 0 of them that it cannot be found. A remark of Salesforce of another form holds the name of 1. In everyday words, without the name: Unable to retrieve … (1).',
      '- CustomObject: 5 of 5 did not come back. Forms of the names: a (5). By how the name ends: no ending of a custom object (5). Salesforce remarked of 1 that it cannot be found. A remark of Salesforce of another form holds the name of 4. In everyday words, without the name: You do not have the proper permissions to access … (3), Not a … type: … (1), Unable to retrieve … (1).',
      '- Layout: 1 of 1 did not come back. Forms of the names: a-a (a) $a a (1). A remark of Salesforce of another form holds the name of 1. In everyday words, without the name: Unable to retrieve … (1).',
    ]);
    for (const name of ['Secret', 'Takeover', 'Hidden', 'Plan', 'User', 'Settings', 'Merger', 'Big']) {
      expect(lines.join('\n')).not.toContain(name);
    }
  });

  it('takes what stands before a dot for an object only in the name of a part of an object', () => {
    // A record of custom metadata is named by its type, which is no object of the list and ends as a name does.
    const lines = missingLines(log, [item('CustomMetadata', 'sp__Tag.Secret', true, false)]);
    expect(lines).toEqual([
      '',
      'Components the org listed and did not hand out, by type. A name is shown as its form only: "a" stands for letters, digits and underscores.',
      '- CustomMetadata: 1 of 1 did not come back. Forms of the names: a.a (1). What stands before the dot, as CustomObject: is not in the list (1).',
    ]);
  });

  it('says when the snapshot kept fewer remarks than Salesforce made', () => {
    const remark = "Entity of type 'CustomObject' named 'SecretPlan' cannot be found";
    const items = [item('CustomObject', 'SecretPlan', true, false)];
    expect(missingLines(log, items, [remark], 1).at(-1)).toBe(
      '- CustomObject: 1 of 1 did not come back. Forms of the names: a (1). By how the name ends: no ending of a custom object (1). Salesforce remarked of 1 that it cannot be found.',
    );
    expect(missingLines(log, items, [remark], 70).slice(-2)).toEqual([
      '',
      'Salesforce made 70 remarks about the retrieves, and the snapshot keeps 1 of them. The counts above of what Salesforce remarked can be too low.',
    ]);
    // Nothing is missing: there is no count that could be too low.
    expect(missingLines(log, [item('CustomObject', 'SecretPlan', true, true)], [], 70)).toEqual([]);
  });
});

describe('deploying the fixture project', () => {
  it('sends the whole project as one deploy without tests, and says how it went', async () => {
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(text().replace(/after \d+ seconds/g, 'after N seconds')).toBe(
      [
        'The deploy of the fixture project ended as Succeeded after N seconds.',
        'Components of the fixture project: 180. Salesforce counted 99, deployed 99 and found errors in 0.',
        'Of the components Salesforce accepted, 49 are new in the org, 50 were changed, and 0 were as they are.',
        'The fixture project is in the test org. No Apex test was run.',
      ].join('\n'),
    );
    // The project, and no draft of a flow: that is a step of its own.
    expect(metadata.deploys).toHaveLength(1);
    for (const deploy of metadata.deploys) {
      expect(deploy.options).toEqual({ rollbackOnError: 'true', singlePackage: 'true', testLevel: 'NoTestRun' });
    }
    // The zip file holds every file of the project, in the layout of the Metadata API, and its list of contents.
    const sent = metadata.deploys[0]?.files ?? [];
    expect(sent).toContain('package.xml');
    expect(sent).toContain('classes/InvoiceService.cls');
    expect(sent).toContain('triggers/InvoiceTrigger.trigger');
    expect(sent).toContain('objects/Invoice__c.object');
    expect(sent).toContain('objects/User.object');
    expect(sent).toContain('labels/CustomLabels.labels');
    expect(sent).toContain('customMetadata/Billing_Rule.Default.md');
    expect(sent).toContain('customPermissions/Approve_Large_Invoices.customPermission');
    expect(sent).toContain('globalValueSets/Billing_Region.globalValueSet');
    expect(sent).toContain('flows/Invoice_Recalculate.flow');
    expect(sent).toContain('workflows/Invoice__c.workflow');
    expectNoSecret(text());
  });

  it('sends the outbound message with the user it logs in as, and no file with the made-up user', async () => {
    // The project names a user that does not exist, because no user name of an org may stand in the repository.
    const inProject = readFileSync(
      join(FIXTURES_DIR, 'billing-sfdx/force-app/main/default/workflows/Invoice__c.workflow-meta.xml'),
      'utf8',
    );
    expect(inProject).toContain(`<integrationUser>${MADE_UP_USER}</integrationUser>`);
    expect(MADE_UP_USER).toMatch(/\.invalid$/);

    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    const sent = metadata.deploys[0]?.texts ?? new Map<string, string>();
    expect(sent.get('workflows/Invoice__c.workflow')).toBe(inProject.replace(MADE_UP_USER, USERNAME));
    for (const deploy of metadata.deploys) {
      for (const [path, content] of deploy.texts) expect(content.includes(MADE_UP_USER), path).toBe(false);
    }
    // The user is in the file that is sent, and in no line of the log.
    expectNoSecret(text());
  });

  it('sends, when it is asked for the draft, one flow as a draft that reads another field, and not the project', async () => {
    const first = collected();
    await deployFixture(first.log, { env: environment(), pollMs: 5, draft: true });
    expect(first.log.failed).toBe(false);
    expect(first.text().replace(/after \d+ seconds/g, 'after N seconds')).toBe(
      [
        'The deploy of a draft of the flow Invoice_Recalculate ended as Succeeded after N seconds.',
        'Salesforce counted 1, deployed 1 and found errors in 0.',
        'Of the components Salesforce accepted, 0 are new in the org, 1 were changed, and 0 were as they are.',
        'Salesforce took the draft. Whether the flow Invoice_Recalculate now has an active version and a newer draft, and which of the two the org hands out, is for the steps that read the org and ask it about its flows to say.',
      ].join('\n'),
    );
    expectNoSecret(first.text());
    // One deploy, of one flow.
    expect(metadata.deploys).toHaveLength(1);
    const [draft] = metadata.deploys;
    expect(draft?.options).toEqual({ rollbackOnError: 'true', singlePackage: 'true', testLevel: 'NoTestRun' });
    expect(draft?.files).toEqual(['flows/Invoice_Recalculate.flow', 'package.xml']);

    // The project, to hold the draft against the version the project sends as active.
    const { log } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(metadata.deploys).toHaveLength(2);
    const project = metadata.deploys[1];
    expect(draft?.texts.get('package.xml')).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<Package xmlns="http://soap.sforce.com/2006/04/metadata">',
        '    <types>',
        '        <members>Invoice_Recalculate</members>',
        '        <name>Flow</name>',
        '    </types>',
        '    <version>65.0</version>',
        '</Package>',
        '',
      ].join('\n'),
    );
    const active = project?.texts.get('flows/Invoice_Recalculate.flow') ?? '';
    const newer = draft?.texts.get('flows/Invoice_Recalculate.flow') ?? '';
    expect(active).toContain('<status>Active</status>');
    expect(newer).toContain('<status>Draft</status>');
    // Line by line, the draft differs in the three places the tool names, and nowhere else.
    const lines = active.split('\n');
    const changed = newer.split('\n').flatMap((line, at) => (line === lines[at] ? [] : [[lines[at], line]]));
    expect(newer.split('\n')).toHaveLength(lines.length);
    expect(changed.map(([from, to]) => [from?.trim(), to?.trim()])).toEqual([
      [
        '<leftValueReference>invoice.Due_Date__c</leftValueReference>',
        '<leftValueReference>invoice.Paid_Date__c</leftValueReference>',
      ],
      [
        expect.stringMatching(/^<description>Adds up /) as string,
        expect.stringMatching(/^<description>A draft that is newer than the active version\. Adds up /) as string,
      ],
      ['<status>Active</status>', '<status>Draft</status>'],
    ]);
    expect(DRAFT_CHANGES).toHaveLength(3);
    // The field the draft reads is one the active version only holds in a text. So the answer key has no reference
    // from the flow to it, and a row of the Dependency API with that pair can only be of the draft.
    expect(active).not.toMatch(/[.>]Paid_Date__c</);
    const key = loadAnswerKey();
    expect(
      key.references.filter(
        (one) => one.from.startsWith('Flow:invoice_recalculate') && one.to === 'CustomField:invoice__c.paid_date__c',
      ),
    ).toEqual([]);
  });

  it('says when Salesforce refuses the draft, and shows of its problem the everyday words only', async () => {
    metadata.deployProblems.push({
      type: 'Flow',
      fullName: 'Invoice_Recalculate',
      fileName: 'flows/Invoice_Recalculate.flow',
      problem: `The user ${USERNAME} may not change a flow`,
    });
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5, draft: true });
    expect(log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(1);
    expect(
      text()
        .replace(/after \d+ seconds/g, 'after N seconds')
        .split('\n'),
    ).toEqual([
      '::error::The deploy of a draft of the flow Invoice_Recalculate ended as Failed after N seconds.',
      'Salesforce counted 1, deployed 0 and found errors in 1.',
      '1. Flow Invoice_Recalculate, file flows/Invoice_Recalculate.flow',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: The user … may not … a …',
    ]);
    expectNoSecret(text());
  });

  it('names what Salesforce did not accept: the component and the place, and the problem if its form is known', async () => {
    metadata.deployProblems.push(
      {
        type: 'ApexClass',
        fullName: 'InvoiceService',
        fileName: 'classes/InvoiceService.cls',
        line: 14,
        column: 9,
        problem: 'Variable does not exist: Amount__c',
      },
      {
        type: 'ApexClass',
        fullName: 'InvoiceSelector',
        fileName: 'classes/InvoiceSelector.cls',
        line: 3,
        column: 1,
        problem: `The user ${USERNAME} of ${mock.url} may not do this`,
      },
      {
        type: 'CustomObject',
        fullName: 'Secret_Plan__c',
        fileName: 'objects/Secret_Plan__c.object',
        problem: 'Entity is not org-accessible',
      },
      {
        type: 'ApexClass',
        fullName: 'SecretPlan',
        fileName: 'classes/SecretPlan.cls',
        line: 2,
        column: 4,
        problem: 'Variable does not exist: Amount__c',
      },
      {
        type: 'ApexClass',
        fullName: 'InvoiceBatch',
        fileName: 'classes/InvoiceBatch.cls',
        line: 5,
        column: 2,
        problem: 'Invalid type: SecretPlan',
      },
    );
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(
      text()
        .replace(/after \d+ seconds/, 'after N seconds')
        .split('\n')
        .slice(0, 2)
        .concat(text().split('\n').slice(2)),
    ).toEqual([
      '::error::The deploy of the fixture project ended as Failed after N seconds.',
      'Components of the fixture project: 180. Salesforce counted 99, deployed 0 and found errors in 5.',
      '1. ApexClass InvoiceService, file classes/InvoiceService.cls, line 14, column 9',
      '   Problem: Variable does not exist: Amount__c',
      '2. ApexClass InvoiceSelector, file classes/InvoiceSelector.cls, line 3, column 1',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: The user … of … may not do this',
      '3. CustomObject (a name that is not of the fixture project)',
      '   Problem: Entity is not org-accessible',
      '4. ApexClass (a name that is not of the fixture project), line 2, column 4',
      '   Problem: not shown, because it is about something that is not a component of the fixture project. The page "Deployment Status" in the Setup of the test org shows it.',
      '5. ApexClass InvoiceBatch, file classes/InvoiceBatch.cls, line 5, column 2',
      '   Problem: not shown, because it names something that is not in the fixture project. The page "Deployment Status" in the Setup of the test org shows it.',
    ]);
    expectNoSecret(text());
    expect(text()).not.toContain('Secret_Plan');
    expect(text()).not.toContain('SecretPlan');
  });

  it('says which secrets are missing, and asks the org nothing', async () => {
    const { log, text } = collected();
    await deployFixture(log, {
      env: { ...environment(), ORGLENS_JWT_TEST_ORG_KEY: ' ', ORGLENS_JWT_TEST_ORG_USERNAME: undefined },
    });
    expect(log.failed).toBe(true);
    expect(text()).toBe(
      [
        '::error::The test org was not logged in to: secrets are missing.',
        'Not set in the environment "live-org": ORGLENS_TEST_ORG_USERNAME, ORGLENS_TEST_ORG_JWT_KEY.',
        'docs/live-org-setup.md says how they are set.',
      ].join('\n'),
    );
    expect(mock.requests).toEqual([]);
  });

  it('says with codes only that the login failed', async () => {
    mock.key = null;
    const { log, text } = collected();
    await deployFixture(log, { env: environment() });
    expect(log.failed).toBe(true);
    expect(text()).toBe(
      [
        '::error::The fixture project was not deployed, because the login to the test org failed: LOGIN_FAILED (JWT_REJECTED).',
        'The message is not shown here. docs/cli.md lists the codes.',
      ].join('\n'),
    );
    expect(metadata.deploys).toEqual([]);
    expectNoSecret(text());

    const draft = collected();
    await deployFixture(draft.log, { env: environment(), draft: true });
    expect(draft.log.failed).toBe(true);
    expect(draft.text()).toBe(
      [
        '::error::A draft of the flow Invoice_Recalculate was not deployed, because the login to the test org failed: LOGIN_FAILED (JWT_REJECTED).',
        'The message is not shown here. docs/cli.md lists the codes.',
      ].join('\n'),
    );
    expect(metadata.deploys).toEqual([]);
  });

  it('refuses to change a file that does not hold what is to be changed exactly once', () => {
    // The file of the outbound message and the flow that gets a draft are changed this way, before the login.
    expect(changedOnce('<a>one</a>', 'one', 'two', 'The file')).toBe('<a>two</a>');
    expect(changedOnce('<a>one</a>', 'one', '$&$1', 'The file')).toBe('<a>$&$1</a>');
    expect(() => changedOnce('<a>one</a>', 'three', 'two', 'The file')).toThrow(
      'The file does not hold "three" exactly once.',
    );
    expect(() => changedOnce('<a>one</a><b>one</b>', 'one', 'two', 'The file')).toThrow(
      'The file does not hold "one" exactly once.',
    );
  });

  it('says that the org refused the deploy, with the code of the fault and without its text', async () => {
    mock.intercept = (request) =>
      /<(?:\w+:)?deploy[\s>]/.test(request.body)
        ? {
            status: 500,
            type: 'text/xml',
            body: `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><soapenv:Fault><faultcode>sf:INSUFFICIENT_ACCESS</faultcode><faultstring>INSUFFICIENT_ACCESS: the user ${USERNAME} may not deploy</faultstring></soapenv:Fault></soapenv:Body></soapenv:Envelope>`,
          }
        : undefined;
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(text()).toBe(
      '::error::The deploy of the fixture project could not be started (INSUFFICIENT_ACCESS). What the org or the library said is not shown here.',
    );
    expectNoSecret(text());
  });

  /** Answers the requests for the state of a deploy that `fails` says so of with "service unavailable". */
  const stateUnavailable = (fails: (asked: number) => boolean): (() => number) => {
    let asked = 0;
    mock.intercept = (request) => {
      if (!request.body.includes('checkDeployStatus')) return undefined;
      asked += 1;
      return fails(asked) ? { status: 503, type: 'text/plain', body: `No service for ${USERNAME}` } : undefined;
    };
    return () => asked;
  };

  it('asks for the state of the deploy until it has ended', async () => {
    metadata.pollsBeforeDone = 3;
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    const asked = ['deploy', 'checkDeployStatus', 'checkDeployStatus', 'checkDeployStatus', 'checkDeployStatus'];
    expect(metadata.calls.map((call) => call.operation)).toEqual(asked);
    expect(text()).toContain('The fixture project is in the test org.');
  });

  it('gives up a deploy that does not end in time, and says that it may still run', async () => {
    metadata.hold = true;
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 20, deployMs: 1_000 });
    expect(log.failed).toBe(true);
    expect(text()).toBe(
      [
        '::error::The deploy of the fixture project did not end within 1 second.',
        'It may still be running in the test org.',
      ].join('\n'),
    );
    expect(metadata.calls.filter((call) => call.operation === 'checkDeployStatus').length).toBeGreaterThan(5);
  });

  it('asks again when the org does not say how far the deploy is, and goes on when it does', async () => {
    const asked = stateUnavailable((count) => count <= 4);
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    // Four times in vain and once with an answer.
    expect(asked()).toBe(5);
    expect(text()).toContain('The deploy of the fixture project ended as Succeeded');
  });

  it('says that the deploy was started when the org stops saying how far it is', async () => {
    const asked = stateUnavailable(() => true);
    const { log, text } = collected();
    await deployFixture(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(asked()).toBe(5);
    expect(text()).toBe(
      [
        '::error::The deploy of the fixture project was started, and the org did not say 5 times in a row how far it is (ERROR_HTTP_503).',
        'It may still be running in the test org. What the org or the library said is not shown here.',
      ].join('\n'),
    );
    expect(metadata.deploys).toHaveLength(1);
    expectNoSecret(text());
  });
});

describe('validating the changes of the history', () => {
  const titles = (): string[] => historyValidations().map(validationTitle);

  it('validates each component a commit takes away on its own, and each change of type, as the key has them', () => {
    const validations = historyValidations();
    const key = loadAnswerKey();
    expect(validations.map((one) => `${one.commit}: ${validationTitle(one)}`)).toEqual([
      'change-type: the change of CustomField Invoice__c.Due_Date__c from Date to Text',
      'delete-schema: the delete of CustomField Invoice__c.Amount__c',
      'delete-schema: the delete of CustomObject Tax_Code__c',
      'delete-schema: the delete of GlobalValueSet Billing_Region',
      'delete-code: the delete of ApexClass InvoiceController',
      'delete-code: the delete of ApexTrigger InvoiceLineTrigger',
      'delete-code: the delete of ApexPage InvoiceList',
      'delete-code: the delete of LightningComponentBundle invoiceBadge',
      'delete-code: the delete of NamedCredential Billing_Gateway',
      'delete-configuration: the delete of Flow Invoice_Recalculate',
      'delete-configuration: the delete of EmailTemplate Billing/Invoice_Overdue',
      'delete-configuration: the delete of CustomMetadata Billing_Rule.Default',
      'delete-configuration: the delete of FieldSet Invoice__c.Invoice_Summary',
      'delete-configuration: the delete of QuickAction Invoice__c.New_Line',
      'delete-configuration: the delete of RecordType Invoice__c.Credit_Note',
      'delete-configuration: the delete of ReportType Invoices_with_Lines',
      'delete-configuration: the delete of ValidationRule Invoice_Line__c.Quantity_Positive',
      'delete-configuration: the delete of WorkflowRule Invoice_Line__c.Stamp_When_Billed and WorkflowFieldUpdate Invoice_Line__c.Stamp_Tax_Code_Of_Invoice',
      'delete-configuration: the delete of WorkflowFieldUpdate Invoice__c.Stamp_Legacy_Code',
      'delete-configuration: the delete of WorkflowOutboundMessage Invoice__c.Notify_Ledger',
      'delete-configuration: the delete of WorkflowTask Invoice__c.Follow_Up_On_Void',
      'delete-configuration: the delete of EmailFolder Billing and EmailTemplate Billing/Invoice_Overdue',
      'delete-configuration: the delete of CustomLabel Overdue_Notice',
      'delete-access: the delete of PermissionSet Invoice_Viewer',
      'delete-access: the delete of MutingPermissionSet Invoice_No_Create',
      'delete-access: the delete of Profile Billing_Clerk',
      'delete-access: the delete of CustomPermission Approve_Large_Invoices',
      'delete-rest: the delete of AuraDefinitionBundle invoicePanel',
      'delete-rest: the delete of WorkflowAlert Invoice__c.Invoice_Overdue_Alert',
      'delete-rest: the delete of PermissionSetGroup Billing_Team',
      'delete-rest: the delete of ExternalCredential Billing_Gateway_Auth',
      'delete-rest: the delete of CustomTab Invoice__c',
      'delete-rest: the delete of CustomApplication Billing',
      'delete-page: the delete of FlexiPage Invoice_Record_Page',
      'delete-page: the delete of CustomApplication Billing',
      'delete-component: the delete of ApexComponent InvoiceLinesTable',
      'delete-component: the delete of EmailTemplate Billing/Invoice_Lines_Summary',
      'delete-layout: the delete of Layout Invoice__c-Invoice Layout',
      'layout-fields: the change of CustomField Invoice__c.Footnote__c from Text to LongTextArea',
      'layout-fields: the delete of CustomField Invoice__c.Replaces__c',
      'layout-fields: the delete of CustomField Invoice__c.Status_Rank__c',
      'layout-fields: the delete of CustomField Invoice_Line__c.Value_Text__c',
    ]);
    // Every component a commit takes away, and every verdict, is of a validation of its commit. A member that a class
    // the commit changes loses is not validated: the tool sends no changed class (decision record 0153).
    for (const change of key.changes) {
      const ofCommit = validations.filter((one) => one.commit === change.commit);
      const covered = new Set(ofCommit.flatMap((one) => one.covers));
      const lost = new Set(change.changed.flatMap((one) => one.removed));
      for (const removed of change.removed) expect(covered.has(removed), `${change.commit}: ${removed}`).toBe(true);
      for (const verdict of change.verdicts) {
        expect(covered.has(verdict.of) !== lost.has(verdict.of), `${change.commit}: ${verdict.of}`).toBe(true);
      }
      // A component the key has refuse is never one that only breaks or is reached in the same validation.
      for (const one of ofCommit) {
        const refusing = new Set(one.refusedBy.map((component) => component.key));
        for (const passing of one.passedBy) expect(refusing.has(passing.key), passing.key).toBe(false);
      }
    }
    // What a destructive change cannot name is never a member: a file of workflow rules or the file of labels.
    const types = new Set(validations.flatMap((one) => one.members.map((member) => member.type)));
    expect(types.has('Workflow')).toBe(false);
    expect(types.has('CustomLabels')).toBe(false);
    // The counts the log says, by the components the verdicts are of.
    const byTitle = new Map(validations.map((one) => [validationTitle(one), one]));
    const amount = byTitle.get('the delete of CustomField Invoice__c.Amount__c');
    expect([amount?.refusedBy.length, amount?.passedBy.length]).toEqual([31, 10]);
    expect(amount?.passedBy.map((one) => `${one.type} ${one.fullName}`)).toEqual([
      'ApexClass InvoiceColumns',
      'ApexClass InvoiceQueries',
      'ApexClass InvoiceSelector',
      'AuraDefinitionBundle invoicePanel',
      'EmailTemplate Billing/Invoice_Overdue',
      'Layout Invoice__c-Invoice Layout',
      'PermissionSet Invoice_Manager',
      'PermissionSet Invoice_Viewer',
      'Profile Billing_Clerk',
      'ReportType Invoices_with_Lines',
    ]);
    // The flow the commit deletes as well still holds the label when the label is validated on its own.
    const label = byTitle.get('the delete of CustomLabel Overdue_Notice');
    expect(label?.covers).toEqual(['CustomLabel:overdue_notice', 'CustomLabels:customlabels']);
    expect(label?.alsoBy.map((one) => one.key)).toEqual(['Flow:invoice_recalculate']);
    // The application a commit deletes as well still shows the tab, and still assigns the page, when each is validated
    // on its own (decision record 0160).
    expect(
      validations
        .filter((one) => one.alsoBy.length > 0)
        .map((one) => `${one.commit}: ${validationTitle(one)}: ${one.alsoBy.map((by) => by.key).join()}`),
    ).toEqual([
      'delete-configuration: the delete of CustomLabel Overdue_Notice: Flow:invoice_recalculate',
      'delete-rest: the delete of CustomTab Invoice__c: CustomApplication:billing',
      'delete-page: the delete of FlexiPage Invoice_Record_Page: CustomApplication:billing',
      'delete-component: the delete of ApexComponent InvoiceLinesTable: EmailTemplate:billing/invoice_lines_summary',
    ]);
    expect(titles()).toHaveLength(42);
  });

  it('writes a manifest that names each component under the type a manifest knows it by', () => {
    const members = [
      {
        key: buildKey({ type: 'EmailTemplate', fullName: 'Billing/Invoice_Overdue' }),
        type: 'EmailTemplate',
        fullName: 'Billing/Invoice_Overdue',
      },
      { key: buildKey({ type: 'EmailFolder', fullName: 'Billing' }), type: 'EmailFolder', fullName: 'Billing' },
      { key: buildKey({ type: 'ApexClass', fullName: 'A&B' }), type: 'ApexClass', fullName: 'A&B' },
    ];
    expect(manifestOf(members, '65.0', (type) => (type === 'EmailFolder' ? 'EmailTemplate' : type))).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<Package xmlns="http://soap.sforce.com/2006/04/metadata">',
        '    <types>',
        '        <members>A&amp;B</members>',
        '        <name>ApexClass</name>',
        '    </types>',
        '    <types>',
        '        <members>Billing</members>',
        '        <members>Billing/Invoice_Overdue</members>',
        '        <name>EmailTemplate</name>',
        '    </types>',
        '    <version>65.0</version>',
        '</Package>',
        '',
      ].join('\n'),
    );
    expect(manifestOf([], null)).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Package xmlns="http://soap.sforce.com/2006/04/metadata">\n</Package>\n',
    );
  });

  it('finds the components of the fixture project a text names, and nothing that only holds such a name', () => {
    const components = loadAnswerKey().components;
    const found = (text: unknown): string[] =>
      namedIn(text, components).map(
        ({ component, inWords, shared }) =>
          `${component.type} ${component.fullName}${inWords ? ' (in words)' : ''}${shared ? ' (shared)' : ''}`,
      );
    expect(
      found(
        'This custom field is referenced elsewhere in salesforce.com. : Class.InvoiceService.openInvoices: line 12',
      ),
    ).toEqual(['ApexClass InvoiceService']);
    // A field by its full name, and not its object as well; a flow by its label, which is its name in words.
    expect(
      found('Invoice__c.Amount__c is used by Flow - Invoice Recalculate (version 1), and by INVOICE__C.TOTAL__C'),
    ).toEqual([
      'CustomField Invoice__c.Amount__c',
      'Flow Invoice_Recalculate (in words)',
      'CustomField Invoice__c.Total__c',
    ]);
    // The last part of a name by itself, and not after the name of another object.
    expect(found('Amount__c is used')).toEqual(['CustomField Invoice__c.Amount__c']);
    expect(found('Opportunity.Amount__c and Account.Due_Date__c are used')).toEqual([]);
    // A name that is part of a longer one is no name of the fixture project, nor is a label that goes on.
    expect(
      found(
        'Invoice_Recalculate_Copy, SecretInvoiceService, invoiceBadge2, ÄInvoiceService and Invoice Recalculate Copy are of the org',
      ),
    ).toEqual([]);
    // A version of the flow, as a file of a retrieve names it.
    expect(found('flows/Invoice_Recalculate-2.flow')).toEqual(['Flow Invoice_Recalculate']);
    // The last part of a name counts where it is written as a name, and not where it is a word of the sentence.
    expect(found('The default of Account_Limit and of Billing_Rule.Default')).toEqual([
      'CustomMetadata Billing_Rule.Account_Limit',
      'CustomMetadata Billing_Rule.Default',
    ]);
    // A name that is a word counts only as it is written, and not where a label goes on with it.
    expect(found('The billing of Billing Street')).toEqual([]);
    expect(found('This tab is used in an app: Billing')).toEqual([
      'CustomApplication Billing (shared)',
      'EmailFolder Billing (shared)',
    ]);
    expect(found(undefined)).toEqual([]);
    expect(found('')).toEqual([]);
  });

  it('says of an answer whether it is what the key says, and which of the components that refer the problems name', () => {
    const byTitle = new Map(historyValidations().map((one) => [validationTitle(one), one]));
    const component = (type: string, fullName: string): { key: ComponentKey; type: string; fullName: string } => ({
      key: buildKey({ type, fullName }),
      type,
      fullName,
    });
    const tab = byTitle.get('the delete of CustomTab Invoice__c');
    const trigger = byTitle.get('the delete of ApexTrigger InvoiceLineTrigger');
    const page = byTitle.get('the delete of ApexPage InvoiceList');
    const label = byTitle.get('the delete of CustomLabel Overdue_Notice');
    const amount = byTitle.get('the delete of CustomField Invoice__c.Amount__c');
    if (
      tab === undefined ||
      trigger === undefined ||
      page === undefined ||
      label === undefined ||
      amount === undefined
    ) {
      throw new Error('A validation is missing.');
    }
    const taken = { succeeded: true, state: 'Succeeded', failures: [] };
    const refused = { succeeded: false, state: 'Failed', failures: [{ problem: 'In use', problemType: 'Error' }] };
    expect(verdictLines(trigger, taken, [])).toEqual({
      lines: ['As the key says: Salesforce would take it, and nothing refers to it in the key.'],
      agreement: 'as',
    });
    expect(verdictLines(page, refused, [component('ApexPage', 'InvoiceList')])).toEqual({
      lines: [
        'Not as the key says: Salesforce would refuse it, and the key has 1 component that refers to it, and it breaks or is only reached.',
        'The problems name 0 of the 1 that break or are only reached.',
      ],
      agreement: 'not',
    });
    expect(
      verdictLines(tab, refused, [
        component('CustomTab', 'Invoice__c'),
        component('CustomObject', 'Invoice__c'),
        component('Profile', 'Billing_Clerk'),
        component('CustomApplication', 'Billing'),
        component('ApexClass', 'InvoiceService'),
      ]),
    ).toEqual({
      // The application refers to the tab in the key, and the commit takes it away as well (decision record 0160).
      lines: [
        'Not as the key says: Salesforce would refuse it, and the key has 3 components that refer to it, and they break or are only reached.',
        'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: CustomApplication Billing.',
        'The problems name 1 of the 3 that break or are only reached: Profile Billing_Clerk.',
        'They name 1 component of the fixture project that the key does not have refer to it: ApexClass InvoiceService.',
      ],
      agreement: 'not',
    });
    expect(
      verdictLines(label, refused, [
        component('Flow', 'Invoice_Recalculate'),
        component('AuraDefinitionBundle', 'invoicePanel'),
      ]),
    ).toEqual({
      lines: [
        'As the key says: Salesforce would refuse it, and the key has 5 components that refuse it.',
        'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: Flow Invoice_Recalculate. By the rules of the engine, Flow Invoice_Recalculate refuses it.',
        'The problems name 1 of the 5 that refuse it in the key, and 1 of the 1 that the rules have refuse it: Flow Invoice_Recalculate.',
      ],
      agreement: 'as',
    });
    // Refused as the key says, with no component named that refuses it.
    expect(verdictLines(label, refused, [])).toEqual({
      lines: [
        'In part as the key says: Salesforce would refuse it, and the key has 5 components that refuse it.',
        'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: Flow Invoice_Recalculate. By the rules of the engine, Flow Invoice_Recalculate refuses it.',
        'The problems name 0 of the 5 that refuse it in the key, and 0 of the 1 that the rules have refuse it.',
      ],
      agreement: 'unnamed',
    });
    // Only the application refers to the page, and the commit takes it away as well: by the rules it refuses the page
    // while the org holds it (decision record 0162). A refusal that names it is as the key says, and a take is not.
    const flexiPage = byTitle.get('the delete of FlexiPage Invoice_Record_Page');
    if (flexiPage === undefined) throw new Error('The validation of the page is missing.');
    expect(flexiPage.alsoRefusing.map((one) => one.key)).toEqual(['CustomApplication:billing']);
    const application =
      'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: CustomApplication Billing. By the rules of the engine, CustomApplication Billing refuses it.';
    expect(verdictLines(flexiPage, refused, [component('CustomApplication', 'Billing')])).toEqual({
      lines: [
        'As the key says: Salesforce would refuse it, and only what the commit takes away as well refers to it in the key.',
        application,
        'The problems name 1 of the 1 that the rules have refuse it: CustomApplication Billing.',
      ],
      agreement: 'as',
    });
    expect(verdictLines(flexiPage, taken, [])).toEqual({
      lines: [
        'Not as the key says: Salesforce would take it, and only what the commit takes away as well refers to it in the key.',
        application,
      ],
      agreement: 'not',
    });
    // Refused, and the problems name a component that the key has only be reached.
    expect(
      verdictLines(amount, refused, [
        component('ApexClass', 'InvoiceService'),
        component('ReportType', 'Invoices_with_Lines'),
      ]),
    ).toEqual({
      lines: [
        'Not as the key says: Salesforce would refuse it, and the key has 31 components that refuse it, and 10 that break or are only reached.',
        'The problems name 1 of the 31 that refuse it in the key, and 1 of the 10 that break or are only reached: ReportType Invoices_with_Lines.',
      ],
      agreement: 'not',
    });
    // Warnings only, as of a component the org does not hold, are no refusal.
    expect(
      verdictLines(
        label,
        { succeeded: false, state: 'Failed', failures: [{ problem: 'Not found', problemType: 'Warning' }] },
        [],
      ).lines[0],
    ).toBe(
      'Not as the key says: Salesforce answered with warnings only, as it does for a component the org does not hold, and the key has 5 components that refuse it.',
    );
    // What Salesforce refuses to delete whatever refers to it, as earlier runs showed: a record type, and the only layout
    // of an object, of whose profile the key does not know what happens (decision record 0228).
    const recordType = byTitle.get('the delete of RecordType Invoice__c.Credit_Note');
    const layout = byTitle.get('the delete of Layout Invoice__c-Invoice Layout');
    if (recordType === undefined || layout === undefined) throw new Error('A validation is missing.');
    expect(layout.unknownBy.map((one) => one.key)).toEqual(['Profile:billing_clerk']);
    expect([layout.refusedBy, layout.passedBy]).toEqual([[], []]);
    const refusedWith = (problem: string) => ({
      succeeded: false,
      state: 'Failed',
      failures: [
        { problem, problemType: 'Error' },
        { problem: 'Mind that', problemType: 'Warning' },
      ],
    });
    const ofRecordType = refusedWith('Cannot delete a record type through the API');
    const ofLayout = refusedWith('Cannot delete the only layout');
    expect(verdictLines(recordType, ofRecordType, [])).toEqual({
      lines: [
        'As an earlier run showed: Salesforce would refuse it whatever refers to it: the Metadata API does not delete a record type, and the key has 2 components that refer to it, and they break or are only reached.',
        'The problems name 0 of the 2 that break or are only reached.',
      ],
      agreement: 'itself',
    });
    expect(verdictLines(layout, ofLayout, [])).toEqual({
      lines: [
        'As an earlier run showed: Salesforce would refuse it whatever refers to it: it is the only page layout of its object, and the key has 1 component that refers to it, and does not know what happens to it.',
        'The problems name 0 of the 1 of which it does not know what happens to it.',
      ],
      agreement: 'itself',
    });
    // It takes the change, refuses it in other words, says nothing, or names a component that refers to it.
    expect(verdictLines(layout, taken, [])).toEqual({
      lines: [
        'Not as an earlier run showed: Salesforce would take it, and the key has 1 component that refers to it, and does not know what happens to it.',
      ],
      agreement: 'not-itself',
    });
    for (const [validation, outcome] of [
      [layout, ofRecordType],
      [recordType, ofLayout],
      [recordType, refused],
      [recordType, { ...ofRecordType, failures: [...ofRecordType.failures, { problem: 'No', problemType: 'Error' }] }],
    ] as const)
      expect(verdictLines(validation, outcome, []).agreement).toBe('not-itself');
    expect(verdictLines(layout, ofLayout, [component('Profile', 'Billing_Clerk')])).toEqual({
      lines: [
        'Not as an earlier run showed: Salesforce would refuse it, and the key has 1 component that refers to it, and does not know what happens to it.',
        'The problems name 1 of the 1 of which it does not know what happens to it: Profile Billing_Clerk.',
      ],
      agreement: 'not-itself',
    });
    expect(verdictLines(recordType, ofRecordType, [component('Flow', 'Invoice_Review_Screen')]).agreement).toBe(
      'not-itself',
    );
    expect(verdictLines(label, taken, []).lines[0]).toBe(
      'Not as the key says: Salesforce would take it, and the key has 5 components that refuse it.',
    );
    expect(verdictLines(trigger, { succeeded: false, state: 'Canceled', failures: [] }, [])).toEqual({
      lines: ['Not as the key says: Salesforce neither took nor refused it, and nothing refers to it in the key.'],
      agreement: 'not',
    });
  });

  /** What the mock org finds wrong in each validation, as Salesforce might say it. */
  const answers = (sent: SentDeploy): DeployProblem[] => {
    const deleted = sent.texts.get('destructiveChanges.xml') ?? '';
    // The change of type of the due date. The other change of type, of the footnote a layout shows, is taken.
    if ((sent.texts.get('package.xml') ?? '').includes('<members>Invoice__c.Due_Date__c</members>')) {
      return [
        {
          type: 'CustomField',
          fullName: 'Invoice__c.Due_Date__c',
          fileName: 'objects/Invoice__c.object',
          problem: `Cannot change type due to existing references: Apex Class InvoiceService, Apex Class SecretPlan of ${USERNAME}`,
        },
      ];
    }
    if (deleted.includes('<members>Invoice__c.Amount__c</members>')) {
      return [
        {
          type: 'CustomField',
          fullName: 'Invoice__c.Amount__c',
          fileName: 'destructiveChanges.xml',
          problem:
            'This custom field is referenced elsewhere in salesforce.com. : Apex Class - InvoiceService, Apex Class - Secret_Plan, Flow - Invoice Recalculate, Report Type - Invoices_with_Lines',
        },
      ];
    }
    if (deleted.includes('<members>Tax_Code__c</members>')) {
      return [
        {
          type: 'CustomObject',
          fullName: 'Tax_Code__c',
          fileName: 'destructiveChanges.xml',
          problem: 'This object is referenced elsewhere.',
        },
      ];
    }
    if (deleted.includes('<name>Profile</name>')) {
      return [
        {
          type: 'Profile',
          fullName: 'Billing_Clerk',
          fileName: 'destructiveChanges.xml',
          problem: 'No Profile named: Billing_Clerk found',
          problemType: 'Warning',
        },
      ];
    }
    if (deleted.includes('<name>CustomTab</name>')) {
      return [
        {
          type: 'CustomTab',
          fullName: 'Invoice__c',
          fileName: 'destructiveChanges.xml',
          problem: 'This tab is used in an app: Billing',
        },
        {
          type: 'CustomApplication',
          fullName: 'Secret_App',
          fileName: 'applications/Secret_App.app',
          problem: 'Invoice__c is used here',
        },
      ];
    }
    // The page alone, while the application that assigns it is in the org (decision record 0162).
    if (deleted.includes('<name>FlexiPage</name>')) {
      return [
        {
          type: 'FlexiPage',
          fullName: 'Invoice_Record_Page',
          fileName: 'destructiveChanges.xml',
          problem: 'You cannot delete Invoice_Record_Page while an app assigns it.',
        },
      ];
    }
    // The Visualforce component alone, while the email template that holds it is in the org (decision record 0163).
    if (deleted.includes('<name>ApexComponent</name>')) {
      return [
        {
          type: 'ApexComponent',
          fullName: 'InvoiceLinesTable',
          fileName: 'destructiveChanges.xml',
          problem:
            'This Visualforce component is referenced elsewhere in salesforce.com. : Email Template - Invoice_Lines_Summary',
        },
      ];
    }
    return [];
  };

  it('sends each validation as a deploy that is only checked, and says what Salesforce answered against the key', async () => {
    metadata.problemsOf = answers;
    const { log, text } = collected();
    await validateChanges(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(metadata.deploys).toHaveLength(42);
    for (const deploy of metadata.deploys) {
      expect(deploy.options).toEqual({
        checkOnly: 'true',
        rollbackOnError: 'true',
        singlePackage: 'true',
        testLevel: 'NoTestRun',
      });
    }
    const [typed, amount] = metadata.deploys;
    // The change of type: the field as the commit writes it, in the file of its object, and nothing else.
    expect(typed?.files).toEqual(['objects/Invoice__c.object', 'package.xml']);
    const object = typed?.texts.get('objects/Invoice__c.object') ?? '';
    expect(object.match(/<fields>/g)).toHaveLength(1);
    expect(object).toContain('<fullName>Due_Date__c</fullName>');
    expect(object).toContain('<type>Text</type>');
    expect(object).toContain('<defaultValue>TEXT(TODAY() + 30)</defaultValue>');
    expect(typed?.texts.get('package.xml')).toContain('<members>Invoice__c.Due_Date__c</members>');
    // The other change of type, of the footnote that the layout of an invoice shows, is sent the same way.
    const changesOfType = metadata.deploys.filter((sent) => !sent.files.includes('destructiveChanges.xml'));
    expect(changesOfType).toHaveLength(2);
    const footnote = changesOfType[1];
    expect(footnote?.files).toEqual(['objects/Invoice__c.object', 'package.xml']);
    const longText = footnote?.texts.get('objects/Invoice__c.object') ?? '';
    expect(longText.match(/<fields>/g)).toHaveLength(1);
    expect(longText).toContain('<fullName>Footnote__c</fullName>');
    expect(longText).toContain('<type>LongTextArea</type>');
    expect(longText).toContain('<visibleLines>3</visibleLines>');
    expect(footnote?.texts.get('package.xml')).toContain('<members>Invoice__c.Footnote__c</members>');
    // A delete: an empty manifest and the destructive changes.
    expect(amount?.files).toEqual(['destructiveChanges.xml', 'package.xml']);
    for (const sent of metadata.deploys.filter((one) => !changesOfType.includes(one))) {
      expect(sent.files).toEqual(['destructiveChanges.xml', 'package.xml']);
      expect(sent.texts.get('package.xml')).toBe(manifestOf([], '65.0'));
    }
    expect(amount?.texts.get('destructiveChanges.xml')).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<Package xmlns="http://soap.sforce.com/2006/04/metadata">',
        '    <types>',
        '        <members>Invoice__c.Amount__c</members>',
        '        <name>CustomField</name>',
        '    </types>',
        '    <version>65.0</version>',
        '</Package>',
        '',
      ].join('\n'),
    );
    const destructive = metadata.deploys.map((deploy) => deploy.texts.get('destructiveChanges.xml') ?? '');
    // A folder of templates is named as a template, with its template; a file of workflow rules by its rule and its
    // action; the file of labels by its label.
    expect(destructive).toContainEqual(
      expect.stringContaining(
        '        <members>Billing</members>\n        <members>Billing/Invoice_Overdue</members>\n        <name>EmailTemplate</name>',
      ) as string,
    );
    expect(destructive).toContainEqual(
      expect.stringContaining(
        '    <types>\n        <members>Invoice_Line__c.Stamp_Tax_Code_Of_Invoice</members>\n        <name>WorkflowFieldUpdate</name>\n    </types>\n    <types>\n        <members>Invoice_Line__c.Stamp_When_Billed</members>\n        <name>WorkflowRule</name>',
      ) as string,
    );
    expect(destructive).toContainEqual(
      expect.stringContaining('<members>Overdue_Notice</members>\n        <name>CustomLabel</name>') as string,
    );
    for (const one of destructive) expect(one).not.toMatch(/<name>(?:Workflow|CustomLabels|EmailFolder)<\/name>/);

    const lines = text()
      .replace(/after \d+ seconds/g, 'after N seconds')
      .replace(/in \d+ minutes/, 'in N minutes')
      .split('\n');
    expect(lines.slice(0, 18)).toEqual([
      'Validations of the history of the fixture project: 42, of 10 commits. Each is a deploy that Salesforce checks and does not make (checkOnly), without tests.',
      'Validation 1 of 42, of the commit change-type.',
      'The validation of the change of CustomField Invoice__c.Due_Date__c from Date to Text ended as Failed after N seconds.',
      'Salesforce counted 1, deployed 0 and found errors in 1.',
      '1. CustomField Invoice__c.Due_Date__c, file objects/Invoice__c.object',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: Cannot … type … to existing references: … of …',
      '   It names: ApexClass InvoiceService.',
      'As the key says: Salesforce would refuse it, and the key has 9 components that refuse it, and 8 that break or are only reached.',
      'The problems name 1 of the 9 that refuse it in the key, and 0 of the 8 that break or are only reached.',
      'Validation 2 of 42, of the commit delete-schema.',
      'The validation of the delete of CustomField Invoice__c.Amount__c ended as Failed after N seconds.',
      'Salesforce counted 1, deployed 0 and found errors in 1.',
      '1. CustomField Invoice__c.Amount__c, file destructiveChanges.xml',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: This custom field is referenced … in … Type …',
      '   It names: ApexClass InvoiceService, Flow Invoice_Recalculate (in words), ReportType Invoices_with_Lines.',
      // A component the key has only be reached is named, so it may hold the delete as well.
      'Not as the key says: Salesforce would refuse it, and the key has 31 components that refuse it, and 10 that break or are only reached.',
      'The problems name 2 of the 31 that refuse it in the key, and 1 of the 10 that break or are only reached: ReportType Invoices_with_Lines.',
      'Validation 3 of 42, of the commit delete-schema.',
    ]);
    // A delete nothing refuses: Salesforce takes it.
    const trigger = lines.indexOf(
      'The validation of the delete of ApexTrigger InvoiceLineTrigger ended as Succeeded after N seconds.',
    );
    expect(lines.slice(trigger, trigger + 3)).toEqual([
      'The validation of the delete of ApexTrigger InvoiceLineTrigger ended as Succeeded after N seconds.',
      'Salesforce counted 1, deployed 1 and found errors in 0.',
      'Of the components Salesforce would accept, 1 would be deleted, 0 would be new in the org, 0 would be changed, and 0 would stay as they are.',
    ]);
    expect(lines[trigger + 3]).toBe('As the key says: Salesforce would take it, and nothing refers to it in the key.');
    // A warning of a component the org does not have, and a name of the org that is not shown.
    const profile = lines.indexOf(
      'The validation of the delete of Profile Billing_Clerk ended as Failed after N seconds.',
    );
    expect(lines.slice(profile + 2, profile + 6)).toEqual([
      '1. Profile Billing_Clerk, file destructiveChanges.xml, a warning',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: No Profile named: … found',
      '   It names: Profile Billing_Clerk.',
      'Not as the key says: Salesforce answered with warnings only, as it does for a component the org does not hold, and nothing refers to it in the key.',
    ]);
    const tab = lines.indexOf('The validation of the delete of CustomTab Invoice__c ended as Failed after N seconds.');
    expect(lines.slice(tab + 2, tab + 12)).toEqual([
      '1. CustomTab Invoice__c, file destructiveChanges.xml',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: This … is used in an …',
      '   It names: CustomApplication Billing (a name of more than one), EmailFolder Billing (a name of more than one).',
      '2. CustomApplication (a name that is not of the fixture project)',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: … is used here',
      '   It names: CustomField Invoice_Line__c.Invoice__c (a name of more than one), CustomObject Invoice__c (a name of more than one), CustomTab Invoice__c (a name of more than one), Workflow Invoice__c (a name of more than one).',
      'Not as the key says: Salesforce would refuse it, and the key has 3 components that refer to it, and they break or are only reached.',
      // The application refers to the tab in the key, and the commit takes it away as well (decision record 0160).
      'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: CustomApplication Billing.',
      'The problems name 0 of the 3 that break or are only reached.',
      'They name 1 component of the fixture project that the key does not have refer to it: EmailFolder Billing.',
    ]);
    // Only the application refers to the page, and the commit takes it away as well: the rules have it refuse the page.
    const page = lines.indexOf(
      'The validation of the delete of FlexiPage Invoice_Record_Page ended as Failed after N seconds.',
    );
    expect(lines.slice(page + 2, page + 8)).toEqual([
      '1. FlexiPage Invoice_Record_Page, file destructiveChanges.xml',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: You cannot … while an … it.',
      '   It names: FlexiPage Invoice_Record_Page.',
      'In part as the key says: Salesforce would refuse it, and only what the commit takes away as well refers to it in the key.',
      'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: CustomApplication Billing. By the rules of the engine, CustomApplication Billing refuses it.',
      'The problems name 0 of the 1 that the rules have refuse it.',
    ]);
    // Only the template refers to the Visualforce component, and the commit takes it away as well: the rules have it
    // refuse the component, as run 55 showed (decision record 0163).
    const vfComponent = lines.indexOf(
      'The validation of the delete of ApexComponent InvoiceLinesTable ended as Failed after N seconds.',
    );
    expect(lines.slice(vfComponent + 2, vfComponent + 8)).toEqual([
      '1. ApexComponent InvoiceLinesTable, file destructiveChanges.xml',
      '   Problem: not shown, because it is not of a known form. The page "Deployment Status" in the Setup of the test org shows it. Its everyday words: This … component is referenced … in …',
      '   It names: EmailTemplate Billing/Invoice_Lines_Summary.',
      'As the key says: Salesforce would refuse it, and only what the commit takes away as well refers to it in the key.',
      'The commit also takes away 1 component that refers to it, which the org still holds and which has no verdict: EmailTemplate Billing/Invoice_Lines_Summary. By the rules of the engine, EmailTemplate Billing/Invoice_Lines_Summary refuses it.',
      'The problems name 1 of the 1 that the rules have refuse it: EmailTemplate Billing/Invoice_Lines_Summary.',
    ]);
    expect(lines.slice(-4)).toEqual([
      // The mock org takes every other validation, also where the key has components that refuse it.
      'Validations as the key says: 23 of 42, in N minutes.',
      'In part as the key says: 3 and 34. Salesforce would refuse them as the key says, and the problems name none of the components that refuse them in the key or by the rules.',
      '::warning::15 validations did not end as the key says: 2, 4, 5, 8, 10, 11, 12, 14, 22, 23, 26, 27, 29, 31 and 32. The note of the run is to say why, and the key or the rules take what Salesforce says where it is right (decision records 0107 and 0162).',
      '::warning::2 validations did not end as an earlier run showed: 15 and 38. Salesforce refused them then whatever refers to them (REFUSED_BY_ITSELF of validate-changes.ts). The note of the run is to say why, and that list takes what Salesforce says.',
    ]);
    expectNoSecret(text());
    expect(text()).not.toMatch(/Secret|SecretPlan|Secret_Plan|Secret_App/);
  });

  it('says so when every validation ends as the key says, and which ones Salesforce refuses for the component itself', async () => {
    // Salesforce refuses what the key has refused, with a problem that names a component that refuses it in the key,
    // and the two components it deletes in no case, in the words of the earlier runs. It takes the rest.
    const membersOf = (names: readonly string[]): string => [...names].sort().join(' ');
    const validations = historyValidations();
    const byMembers = new Map(
      validations.map((one) => [membersOf(one.members.map((member) => member.fullName)), one] as const),
    );
    const typeChanges = validations.filter((one) => one.change === 'type');
    metadata.problemsOf = (sent) => {
      const deleted = sent.texts.get('destructiveChanges.xml');
      const names = [...(deleted ?? '').matchAll(/<members>([^<]*)<\/members>/g)].map(([, name = '']) => name);
      // A change of type names its field in the manifest.
      const manifest = sent.texts.get('package.xml') ?? '';
      const typeChange = typeChanges.find((one) =>
        one.members.some((member) => manifest.includes(`<members>${member.fullName}</members>`)),
      );
      const validation = deleted === undefined ? typeChange : byMembers.get(membersOf(names));
      // What the commit takes away as well and the rules have refuse it is still in the org (decision record 0162).
      const [refuser] = [...(validation?.refusedBy ?? []), ...(validation?.alsoRefusing ?? [])];
      const [member] = validation?.members ?? [];
      const itself = validation?.refusedByItself ?? null;
      const inItsWords =
        member?.type === 'Layout' ? 'Cannot delete the only one' : 'Cannot delete a record type by API';
      return (refuser === undefined && itself === null) || member === undefined
        ? []
        : [
            {
              type: member.type,
              fullName: member.fullName,
              fileName: deleted === undefined ? 'objects/Invoice__c.object' : 'destructiveChanges.xml',
              problem: itself === null ? `In use by ${refuser?.fullName ?? ''}` : inItsWords,
            },
          ];
    };
    const { log, text } = collected();
    await validateChanges(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(text().split('\n').slice(-3)).toEqual([
      expect.stringMatching(/^Validations as the key says: 40 of 42, in \d+ minutes\.$/) as string,
      'As an earlier run showed: 15 and 38. Salesforce would refuse them whatever refers to them, which the key does not say.',
      'Every other validation ended as the key says.',
    ]);
  });

  /** An answer of the org to `checkDeployStatus` that says it made the deploy, or says nothing of `checkOnly`. */
  const statusAnswer = (checkOnly: string, done: boolean) => ({
    status: 200,
    type: 'text/xml',
    body:
      '<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns="http://soap.sforce.com/2006/04/metadata"><soapenv:Body>' +
      `<checkDeployStatusResponse><result>${checkOnly}<details></details><done>${String(done)}</done><id>0Afxx0000000001AAA</id>` +
      `<numberComponentErrors>0</numberComponentErrors><numberComponentsDeployed>${done ? '1' : '0'}</numberComponentsDeployed><numberComponentsTotal>1</numberComponentsTotal>` +
      `<status>${done ? 'Succeeded' : 'InProgress'}</status><success>${String(done)}</success></result></checkDeployStatusResponse></soapenv:Body></soapenv:Envelope>`,
  });

  it.each([
    ['says that a validation is not only checked', '<checkOnly>false</checkOnly>', false, false],
    ['says nothing of whether a validation is only checked', '', true, false],
    [
      'says that a validation is not only checked and refuses to cancel it',
      '<checkOnly>false</checkOnly>',
      false,
      true,
    ],
  ])('stops at once when Salesforce %s', async (_, checkOnly, done, refusesCancel) => {
    mock.intercept = (request) =>
      request.body.includes('checkDeployStatus')
        ? statusAnswer(checkOnly, done)
        : refusesCancel && request.body.includes('cancelDeploy')
          ? soapFault('INVALID_ID_FIELD', `the user ${USERNAME} may not cancel it`)
          : undefined;
    const { log, text } = collected();
    await validateChanges(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(1);
    if (!refusesCancel) expect(metadata.calls.map((call) => call.operation)).toContain('cancelDeploy');
    expect(text().split('\n')).toEqual([
      'Validations of the history of the fixture project: 42, of 10 commits. Each is a deploy that Salesforce checks and does not make (checkOnly), without tests.',
      'Validation 1 of 42, of the commit change-type.',
      `::error::The org does not say of the validation of the change of CustomField Invoice__c.Due_Date__c from Date to Text that it is only checked. ${refusesCancel ? 'The org refused to cancel it' : 'The step asked the org to cancel it'}, and sends nothing more.`,
      'It may have changed the test org: deploy the fixture project again.',
    ]);
    expectNoSecret(text());
  });

  it('sends no further validation once the time of the step has run out, and says how far it came', async () => {
    const { log, text } = collected();
    await validateChanges(log, { env: environment(), pollMs: 5, budgetMs: 1 });
    expect(log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(1);
    expect(
      text()
        .replace(/in \d+ minutes/, 'in N minutes')
        .split('\n')
        .slice(-3),
    ).toEqual([
      'Validations as the key says: 0 of 42, in N minutes.',
      '::warning::1 validation did not end as the key says: 1. The note of the run is to say why, and the key or the rules take what Salesforce says where it is right (decision records 0107 and 0162).',
      '::error::The time of the step ran out: 1 of 42 validations were made, and no further one was sent.',
    ]);
  });

  it('stops at the first validation that cannot be started, and says nothing of the org', async () => {
    mock.intercept = (request) =>
      /<(?:\w+:)?deploy[\s>]/.test(request.body)
        ? soapFault('INSUFFICIENT_ACCESS', `the user ${USERNAME} may not deploy`)
        : undefined;
    const { log, text } = collected();
    await validateChanges(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(text().split('\n').slice(1)).toEqual([
      'Validation 1 of 42, of the commit change-type.',
      '::error::The validation of the change of CustomField Invoice__c.Due_Date__c from Date to Text could not be started (INSUFFICIENT_ACCESS). What the org or the library said is not shown here.',
    ]);
    expectNoSecret(text());
  });

  it('says which secrets are missing and sends nothing, and with codes only that the login failed', async () => {
    const missing = collected();
    await validateChanges(missing.log, { env: { ...environment(), ORGLENS_JWT_TEST_ORG_KEY: '' } });
    expect(missing.log.failed).toBe(true);
    expect(missing.text().split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');
    expect(mock.requests).toEqual([]);

    mock.key = null;
    const refused = collected();
    await validateChanges(refused.log, { env: environment() });
    expect(refused.log.failed).toBe(true);
    expect(refused.text()).toBe(
      [
        '::error::Nothing was validated, because the login to the test org failed: LOGIN_FAILED (JWT_REJECTED).',
        'The message is not shown here. docs/cli.md lists the codes.',
      ].join('\n'),
    );
    expect(metadata.deploys).toEqual([]);
  });
});

describe('measuring how the test org hands out access', () => {
  /** The folders and endings of the files of the four types in a retrieve. */
  const ACCESS_FILES: Readonly<Record<string, readonly [string, string]>> = {
    Profile: ['profiles', '.profile'],
    PermissionSet: ['permissionsets', '.permissionset'],
    PermissionSetGroup: ['permissionsetgroups', '.permissionsetgroup'],
    MutingPermissionSet: ['mutingpermissionsets', '.mutingpermissionset'],
  };
  /** A profile of the org that is not of the fixture project, and gives access to one component of it. */
  const OTHER_PROFILE = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Profile xmlns="http://soap.sforce.com/2006/04/metadata">',
    '    <custom>true</custom>',
    '    <objectPermissions>',
    '        <allowRead>true</allowRead>',
    '        <object>Invoice__c</object>',
    '    </objectPermissions>',
    '    <userLicense>Salesforce</userLicense>',
    '</Profile>',
    '',
  ].join('\n');

  /**
   * An org that holds the fixture project and a profile of its own, and hands out a file of access as the
   * documentation of the Metadata API says: alone, without the entries that give access to a component; with
   * everything, with entries for components of the org, without the access to a flow, with a flag the repository
   * leaves out and without one it writes, and a permission set without the entries that give nothing, which is what
   * a run may show.
   */
  const accessOrg = async (): Promise<MockMetadata> => {
    const dir = dirs.next();
    cpSync(FIXTURE, join(dir, 'force-app'), { recursive: true });
    writeFileSync(join(dir, 'force-app/main/default/profiles/Secret_Profile.profile-meta.xml'), OTHER_PROFILE);
    const org = await metadataFromSource(join(dir, 'force-app'));
    org.pollsBeforeDone = 0;
    const files = fixtureFiles();
    org.handOutIn = (member, members) => {
      const [folder, ending] = ACCESS_FILES[member.type] ?? [];
      if (folder === undefined || ending === undefined) return undefined;
      const path = `${folder}/${member.fullName}${ending}`;
      const text =
        member.fullName === 'Secret_Profile' ? OTHER_PROFILE : files.get(`${path}-meta.xml`)?.toString('utf8');
      if (text === undefined) return undefined;
      // A group names its permission sets in elements of one line, which stay.
      if (member.type === 'PermissionSetGroup') return { path, text };
      if (!members.some((one) => one.type === 'CustomObject')) {
        // Alone: no entry that gives access to a component.
        return { path, text: text.replace(/ {4}<(\w+)>\n(?: {8}.*\n)+ {4}<\/\1>\n/g, '') };
      }
      const root = /<\/(\w+)>\s*$/.exec(text)?.[1] ?? '';
      // A permission set has no entry for what it does not give.
      const given =
        member.type === 'PermissionSet'
          ? text.replace(/ {4}<(\w+)>\n((?: {8}.*\n)+) {4}<\/\1>\n/g, (block, _element, body: string) =>
              body.includes('>false<') && !body.includes('>true<') ? '' : block,
            )
          : text;
      return {
        path,
        text: given
          .replace(/ {4}<flowAccesses>\n(?: {8}.*\n)+ {4}<\/flowAccesses>\n/g, '')
          .replace(
            /( {4}<applicationVisibilities>\n {8}<application>[^<]*<\/application>\n)(?! {8}<default>)/g,
            '$1        <default>false</default>\n',
          )
          .replace(member.type === 'MutingPermissionSet' ? / {8}<viewAllFields>[^<]*<\/viewAllFields>\n/g : /^$/, '')
          .replace(
            `</${root}>`,
            '    <objectPermissions>\n        <allowRead>false</allowRead>\n        <object>Secret_Object__c</object>\n    </objectPermissions>\n' +
              '    <classAccesses>\n        <apexClass>SecretPlan</apexClass>\n        <enabled>true</enabled>\n    </classAccesses>\n' +
              `</${root}>`,
          ),
      };
    };
    return org;
  };

  it('reads the entries of a file of access, and whether each gives access', () => {
    const file = readAccessFile(
      Buffer.from(
        [
          '<PermissionSet xmlns="http://soap.sforce.com/2006/04/metadata">',
          '<label>A</label>',
          '<tabSettings><tab>Invoice__c</tab><visibility>None</visibility></tabSettings>',
          '<tabSettings><tab>Other__c</tab><visibility>Visible</visibility></tabSettings>',
          '<fieldPermissions><editable>false</editable><field>Invoice__c.Amount__c</field><readable>false</readable></fieldPermissions>',
          '<userPermissions><enabled>true</enabled><name>ViewSetup</name></userPermissions>',
          '<loginIpRanges><endAddress>1</endAddress><startAddress>0</startAddress></loginIpRanges>',
          '<categoryGroupVisibilities><dataCategories>A</dataCategories><dataCategories>B</dataCategories><visibility>NONE</visibility></categoryGroupVisibilities>',
          '<permissionSets>Invoice_Viewer</permissionSets>',
          '</PermissionSet>',
        ].join(''),
      ),
    );
    expect(file?.scalars).toEqual(new Map([['label', ['A']]]));
    // Only a tab is given by its visibility. A child that stands twice keeps both values.
    expect(file?.entries.map((entry) => [entry.element, entry.target, entry.grants])).toEqual([
      ['tabSettings', 'Invoice__c', false],
      ['tabSettings', 'Other__c', true],
      ['fieldPermissions', 'Invoice__c.Amount__c', false],
      ['userPermissions', 'ViewSetup', true],
      ['loginIpRanges', null, null],
      ['categoryGroupVisibilities', null, null],
      ['permissionSets', 'Invoice_Viewer', null],
    ]);
    expect(file?.entries[5]?.values.get('dataCategories')).toBe('A\u0000B');
    expect(readAccessFile(Buffer.from('not a file of metadata'))).toBeNull();

    // A file of the org against the repository: what is missing, what differs, what the org adds.
    const here = readAccessFile(
      Buffer.from(
        '<Profile><classAccesses><apexClass>InvoiceService</apexClass><enabled>true</enabled></classAccesses><custom>true</custom></Profile>',
      ),
    );
    const there = readAccessFile(
      Buffer.from(
        '<Profile><classAccesses><apexClass>InvoiceService</apexClass><enabled>false</enabled><extra>x</extra></classAccesses><userLicense>x</userLicense></Profile>',
      ),
    );
    if (here === null || there === null) throw new Error('A file was not read.');
    const compared = compareAccess(here, there, (type, name) => type === 'ApexClass' && name === 'InvoiceService');
    expect(compared.otherwise.map(({ entry, state }) => [entry.target, state])).toEqual([
      ['InvoiceService', { differs: ['enabled'], adds: ['extra'] }],
    ]);
    expect(compared.scalars).toEqual(
      new Map([
        ['custom', 'missing'],
        ['userLicense', 'added'],
      ]),
    );
    // The entry of the org gives nothing, so it gives no access to the fixture project.
    expect(compared.elements.get('classAccesses')).toEqual({ here: 1, there: 1, asHere: 0, ofFixture: 0, nothing: 1 });
    expect(isWhole(compared)).toBe(false);

    // An entry of the repository that gives nothing may be missing; one that gives something may not.
    const repository = readAccessFile(
      Buffer.from(
        '<PermissionSet><classAccesses><apexClass>A</apexClass><enabled>false</enabled></classAccesses><classAccesses><apexClass>B</apexClass><enabled>true</enabled></classAccesses></PermissionSet>',
      ),
    );
    const onlyB = readAccessFile(
      Buffer.from(
        '<PermissionSet><classAccesses><apexClass>B</apexClass><enabled>true</enabled></classAccesses></PermissionSet>',
      ),
    );
    const onlyA = readAccessFile(
      Buffer.from(
        '<PermissionSet><classAccesses><apexClass>A</apexClass><enabled>false</enabled></classAccesses></PermissionSet>',
      ),
    );
    if (repository === null || onlyB === null || onlyA === null) throw new Error('A file was not read.');
    expect(isWhole(compareAccess(repository, onlyB, () => false))).toBe(true);
    expect(isWhole(compareAccess(repository, onlyA, () => false))).toBe(false);
  });

  it('knows a file of access by its path, with the name the org encodes', () => {
    expect(accessOf('profiles/Custom%3A Sales.profile')).toEqual({ type: 'Profile', name: 'Custom: Sales' });
    expect(accessOf('profiles/Bad%E0.profile')).toEqual({ type: 'Profile', name: 'Bad%E0' });
    expect(accessOf('permissionsets/Invoice_Viewer.permissionset')).toEqual({
      type: 'PermissionSet',
      name: 'Invoice_Viewer',
    });
    expect(accessOf('mutingpermissionsets/M.mutingpermissionset')).toEqual({ type: 'MutingPermissionSet', name: 'M' });
    expect(accessOf('profiles/a/b.profile')).toBeNull();
    expect(accessOf('objects/Invoice__c.object')).toBeNull();
    expect(accessOf('package.xml')).toBeNull();
  });

  it('says what each retrieve gives of the access components of the fixture project, against the repository', async () => {
    const org = await accessOrg();
    // A standard object whose fields the org lists, and not the object.
    org.unlistedParents.add('CustomObject:Account');
    mock.metadata = org;
    mock.dependencies = mockDependencies([
      ...fixtureDependencyRows(org),
      dependencyRow(org, ['PermissionSet', 'Invoice_Viewer'], ['CustomField', 'Invoice__c.Amount__c']),
      dependencyRow(org, ['Profile', 'Secret_Profile'], ['CustomObject', 'Invoice__c']),
    ]);
    const { log, text } = collected();
    await measureAccess(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);

    // Retrieve 1 asks for the access components of the fixture project, retrieve 2 for all of the four types and for
    // every component of the types they give access to that the org lists.
    expect(org.retrieves).toHaveLength(2);
    expect([...(org.retrieves[0] ?? [])].sort()).toEqual([
      'MutingPermissionSet:Invoice_No_Create',
      'PermissionSet:Invoice_Manager',
      'PermissionSet:Invoice_Viewer',
      'PermissionSetGroup:Billing_Team',
      'Profile:Billing_Clerk',
    ]);
    const second = org.retrieves[1] ?? [];
    for (const member of [
      'Profile:Secret_Profile',
      'Profile:Billing_Clerk',
      'CustomObject:Invoice__c',
      'CustomObject:Billing_Rule__mdt',
      'CustomObject:Account',
      'ApexClass:InvoiceService',
      'ApexPage:InvoiceList',
      'CustomTab:Invoice__c',
      'CustomApplication:Billing',
      'CustomPermission:Approve_Large_Invoices',
      'Flow:Invoice_Review_Screen',
      'RecordType:Invoice__c.Credit_Note',
    ]) {
      expect(second).toContain(member);
    }
    expect(second.filter((member) => /^(?:CustomField|Layout|Workflow|CustomLabels?):/.test(member))).toEqual([]);

    const lines = text()
      .replace(/(after|After|took) \d+\.\d s/g, '$1 N s')
      .replace(/\d+ bytes zipped and \d+ unzipped/g, 'B bytes zipped and U unzipped')
      .split('\n');
    expect(lines.slice(0, 9)).toEqual([
      'How the test org hands out profiles, permission sets, permission set groups and muting permission sets (decision record 0105)',
      'After N s: logged in. The org is read with API version 66.0.',
      'The org lists of the four types: Profile 2, PermissionSet 2, PermissionSetGroup 1, MutingPermissionSet 1.',
      'It lists of what they can give access to: CustomObject 7, ApexClass 36, ApexPage 2, CustomTab 1, CustomApplication 1, CustomPermission 1, Flow 10, RecordType 2.',
      'Fields it lists: 62. Objects that only a listed field or record type names, which retrieve 2 asks for as well: 1.',
      'Access components of the fixture project: 5. Listed by the org: 5.',
      'Retrieve 1, the access components of the fixture project alone: 5 members of 4 types. The retrieve ended as Succeeded after N s, with 5 files, B bytes zipped and U unzipped. Salesforce made no remark.',
      'Retrieve 2, every access component the org lists with every component they can give access to: 67 members of 12 types. The retrieve ended as Succeeded after N s, with 103 files, B bytes zipped and U unzipped. Salesforce made no remark.',
      'Of its files, 6 are of the four types. The limits of a retrieve are 10,000 files, 39 MB zipped and 600 MB unzipped, taken here as 39,000,000 and 600,000,000 bytes: it holds 1 %, 0 % and 0 % of them.',
    ]);
    const manager = lines.indexOf(
      'PermissionSet Invoice_Manager (permissionsets/Invoice_Manager.permissionset): 17 entries in the repository.',
    );
    expect(lines.slice(manager, manager + 36)).toEqual([
      'PermissionSet Invoice_Manager (permissionsets/Invoice_Manager.permissionset): 17 entries in the repository.',
      'ELEMENT                     HERE  ALONE  AS HERE  WITH ALL  AS HERE  OF THE FIXTURE  GIVE NOTHING',
      'applicationVisibilities     1     0      0        1         1        1               0',
      'classAccesses               3     0      0        3         2        2               0',
      'customMetadataTypeAccesses  1     0      0        1         1        1               0',
      'customPermissions           1     0      0        1         1        1               0',
      'fieldPermissions            5     0      0        4         4        4               0',
      'flowAccesses                1     0      0        0         0        0               0',
      'objectPermissions           2     0      0        3         2        2               1',
      'pageAccesses                1     0      0        1         1        1               0',
      'recordTypeVisibilities      1     0      0        1         1        1               0',
      'tabSettings                 1     0      0        1         1        1               0',
      'Elements with one value: description the same alone and the same with all; hasActivationRequired the same alone and the same with all; label the same alone and the same with all.',
      'Retrieved alone, 15 entries of the repository did not come back as the repository writes them:',
      '- applicationVisibilities Billing: not in the file.',
      '- classAccesses InvoiceController: not in the file.',
      '- classAccesses InvoicePageController: not in the file.',
      '- customMetadataTypeAccesses Billing_Rule__mdt: not in the file.',
      '- customPermissions Approve_Large_Invoices: not in the file.',
      '- fieldPermissions Invoice__c.Amount__c: not in the file.',
      '- fieldPermissions Invoice__c.Paid_Date__c: not in the file.',
      '- fieldPermissions Invoice__c.Total__c: not in the file.',
      '- fieldPermissions Invoice_Line__c.Quantity__c: not in the file.',
      '- flowAccesses Invoice_Review_Screen: not in the file.',
      '- objectPermissions Invoice__c: not in the file.',
      '- objectPermissions Invoice_Line__c: not in the file.',
      '- pageAccesses InvoiceList: not in the file.',
      '- recordTypeVisibilities Invoice__c.Credit_Note: not in the file.',
      '- tabSettings Invoice__c: not in the file.',
      // An entry that gives nothing and is not in the file is said apart, and does not count.
      'Retrieved alone, 2 entries of the repository that give nothing are not in the file, which does not count: classAccesses ParserTorture and fieldPermissions Invoice__c.Legacy_Code__c.',
      'Retrieved with all, 1 entry of the repository did not come back as the repository writes it:',
      '- flowAccesses Invoice_Review_Screen: not in the file.',
      'Retrieved with all, 2 entries of the repository that give nothing are not in the file, which does not count: classAccesses ParserTorture and fieldPermissions Invoice__c.Legacy_Code__c.',
      'In entries of the repository, retrieved with all, the org also writes default, which the repository leaves out.',
      '',
      'PermissionSet Invoice_Viewer (permissionsets/Invoice_Viewer.permissionset): 13 entries in the repository.',
    ]);
    // A permission set whose only missing entry gives nothing came back whole.
    const viewer = lines.indexOf(
      'PermissionSet Invoice_Viewer (permissionsets/Invoice_Viewer.permissionset): 13 entries in the repository.',
    );
    const viewerWithAll = lines.indexOf(
      'Retrieved with all, every other entry of the repository came back as the repository writes it.',
      viewer,
    );
    expect(lines.slice(viewerWithAll, viewerWithAll + 3)).toEqual([
      'Retrieved with all, every other entry of the repository came back as the repository writes it.',
      'Retrieved with all, 1 entry of the repository that gives nothing is not in the file, which does not count: customPermissions Approve_Large_Invoices.',
      'In entries of the repository, retrieved with all, the org also writes default, which the repository leaves out.',
    ]);
    const muting = lines.indexOf(
      'MutingPermissionSet Invoice_No_Create (mutingpermissionsets/Invoice_No_Create.mutingpermissionset): 1 entry in the repository.',
    );
    expect(lines.slice(muting + 1, muting + 9)).toEqual([
      'ELEMENT            HERE  ALONE  AS HERE  WITH ALL  AS HERE  OF THE FIXTURE  GIVE NOTHING',
      'classAccesses      0     0      0        1         0        0               0',
      'objectPermissions  1     0      0        2         0        1               1',
      'Elements with one value: label the same alone and the same with all.',
      'Retrieved alone, 1 entry of the repository did not come back as the repository writes it:',
      '- objectPermissions Invoice__c: not in the file.',
      'Retrieved with all, 1 entry of the repository did not come back as the repository writes it:',
      '- objectPermissions Invoice__c: the org writes viewAllFields otherwise or not at all.',
    ]);
    // A group: its permission sets, which the element itself names.
    const group = lines.indexOf(
      'PermissionSetGroup Billing_Team (permissionsetgroups/Billing_Team.permissionsetgroup): 3 entries in the repository.',
    );
    expect(lines.slice(group + 1, group + 6)).toEqual([
      'ELEMENT               HERE  ALONE  AS HERE  WITH ALL  AS HERE  OF THE FIXTURE  GIVE NOTHING',
      'mutingPermissionSets  1     1      1        1         1        1               0',
      'permissionSets        2     2      2        2         2        2               0',
      'Elements with one value: description the same alone and the same with all; hasActivationRequired the same alone and the same with all; label the same alone and the same with all; status the same alone and the same with all.',
      'Retrieved alone, every entry of the repository came back as the repository writes it.',
    ]);

    // The profile of the org is counted, and not named.
    const others = lines.indexOf(
      'The access components of the org that are not of the fixture project, as retrieve 2 gave them, in numbers: Profile 1, PermissionSet 0, PermissionSetGroup 0, MutingPermissionSet 0.',
    );
    expect(lines.slice(others, others + 4)).toEqual([
      'The access components of the org that are not of the fixture project, as retrieve 2 gave them, in numbers: Profile 1, PermissionSet 0, PermissionSetGroup 0, MutingPermissionSet 0.',
      'TYPE     ELEMENT            ENTRIES  OF THE FIXTURE  GIVE NOTHING',
      'Profile  classAccesses      1        0               0',
      'Profile  objectPermissions  2        1               1',
    ]);
    const rows = lines.indexOf('The Dependency API (MetadataComponentDependency)');
    expect(lines.slice(rows + 1, rows + 6)).toEqual([
      `Rows with an end of one of the four types: 2 of ${String(fixtureDependencyRows(org).length + 2)}.`,
      'FROM           TO            ROWS  OF THE FIXTURE PROJECT',
      'PermissionSet  CustomField   1     1',
      'Profile        CustomObject  1     0',
      'A row is counted as of the fixture project where its end of the four types is a component of it.',
    ]);
    expect(lines.slice(-3)).toEqual([
      expect.stringMatching(/^Requests to the org: \d+\. The step took N s\.$/) as string,
      'Of the 5 access components of the fixture project, retrieve 1 gave 1 with every entry of the repository as the repository writes it, and retrieve 2 gave 3. An entry that gives nothing and is not in the file of the org does not count.',
      '::warning::Retrieve 2 did not give PermissionSet Invoice_Manager and MutingPermissionSet Invoice_No_Create as the repository writes them, though decision record 0105 expects it to. The lines above say which entries.',
    ]);
    expectNoSecret(text());
    expect(text()).not.toMatch(/Secret/);
  });

  it('says so where the retrieve with everything fails, and fails', async () => {
    metadata.maxFiles = 20;
    const { log, text } = collected();
    await measureAccess(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    const lines = text()
      .replace(/(after|After) \d+\.\d s/g, '$1 N s')
      .split('\n');
    expect(lines).toContain(
      'Retrieve 2, every access component the org lists with every component they can give access to: 66 members of 12 types. After N s, the retrieve ended as Failed (LIMIT_EXCEEDED).',
    );
    expect(lines).toContain(
      'Profile Billing_Clerk (profiles/Billing_Clerk.profile): 18 entries in the repository. No file of it that can be read came back in retrieve 2.',
    );
    expect(lines.at(-1)).toBe(
      '::error::Retrieve 2 did not end as succeeded. So a measure is missing. The lines above say how.',
    );
    expectNoSecret(text());
  });

  it('goes on without a type the org does not list, asks retrieve 2 without it, and fails', async () => {
    metadata.failing.add('ApexClass');
    metadata.failing.add('CustomField');
    const { log, text } = collected();
    await measureAccess(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(metadata.retrieves).toHaveLength(2);
    expect((metadata.retrieves[1] ?? []).filter((member) => member.startsWith('ApexClass:'))).toEqual([]);
    const lines = text().split('\n');
    expect(lines).toContain(
      'The org did not list the components of the type ApexClass (INVALID_TYPE). Retrieve 2 is asked without what it would have added, and the step fails at its end.',
    );
    expect(lines).toContain(
      'It lists of what they can give access to: CustomObject 8, ApexClass not listed, ApexPage 2, CustomTab 1, CustomApplication 1, CustomPermission 1, Flow 10, RecordType 2.',
    );
    expect(lines).toContain(
      'Fields it lists: none, since it did not list them. Objects that only a listed field or record type names, which retrieve 2 asks for as well: 0.',
    );
    expect(lines.at(-1)).toBe(
      '::error::The org did not list ApexClass and CustomField, so retrieve 2 was asked without what they would have added. So a measure is missing. The lines above say how.',
    );
    expectNoSecret(text());
  });

  it('waits for a retrieve no longer than its time, and reads no rows once the time for them has passed', async () => {
    metadata.hold = true;
    const { log, text } = collected();
    await measureAccess(log, { env: environment(), pollMs: 5, retrieveMs: 200, rowsUntilMs: 0 });
    expect(log.failed).toBe(true);
    const lines = text()
      .replace(/(after|After) \d+\.\d s/g, '$1 N s')
      .split('\n');
    expect(lines).toContain(
      'Retrieve 1, the access components of the fixture project alone: 5 members of 4 types. After N s, the retrieve had not ended, and was not waited for any longer: one retrieve is waited for 0.2 s, and both together 40 minutes from the start of the step.',
    );
    expect(lines).toContain(
      'Not read: 0.0 s have passed since the start of the step, and the step has to end within its time limit.',
    );
    expect(lines.slice(-2)).toEqual([
      '::warning::The rows of the Dependency API were not read. The lines above say why.',
      '::error::Retrieve 1 and retrieve 2 did not end as succeeded. So a measure is missing. The lines above say how.',
    ]);
    expect(mock.requests.some((request) => request.path.includes('/tooling/query'))).toBe(false);
    expectNoSecret(text());
  });

  it('says which secrets are missing and asks nothing, and with codes only that the login failed', async () => {
    const missing = collected();
    await measureAccess(missing.log, { env: { ...environment(), ORGLENS_JWT_TEST_ORG_KEY: '' } });
    expect(missing.log.failed).toBe(true);
    expect(missing.text().split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');
    expect(mock.requests).toEqual([]);

    mock.key = null;
    const refused = collected();
    await measureAccess(refused.log, { env: environment() });
    expect(refused.log.failed).toBe(true);
    expect(refused.text()).toBe(
      [
        '::error::Nothing was measured, because the login to the test org failed: LOGIN_FAILED (JWT_REJECTED).',
        'The message is not shown here. docs/cli.md lists the codes.',
      ].join('\n'),
    );
    expect(metadata.retrieves).toEqual([]);
  });
});

describe('measuring which dates of change the test org moves', () => {
  /** The changed components, as `Type:FullName`, sorted. */
  const CHANGED = CHANGES.map((one) => `${one.type}:${one.fullName}`).sort();
  /** Whether a deploy sends a changed component changed, by `Type:FullName`. */
  const sentChanged = new Map(
    CHANGES.map((one) => [
      `${one.type}:${one.fullName}`,
      (sent: SentDeploy): boolean => sent.texts.get(one.sentAs)?.includes(one.marker) === true,
    ]),
  );
  /** The types of the changed components, whose dates do not move in the mock org, or which it gives no date. */
  const STAYS = 'ValidationRule:';
  const UNDATED = 'CustomLabel:';
  /** The types of the changed components, sorted. */
  const TYPES = [
    'ApexClass',
    'ApexComponent',
    'ApexPage',
    'ApexTrigger',
    'AuraDefinitionBundle',
    'CustomApplication',
    'CustomField',
    'CustomLabel',
    'CustomMetadata',
    'CustomPermission',
    'EmailFolder',
    'EmailTemplate',
    'ExternalCredential',
    'FlexiPage',
    'GlobalValueSet',
    'LightningComponentBundle',
    'MutingPermissionSet',
    'NamedCredential',
    'PermissionSet',
    'PermissionSetGroup',
    'Profile',
    'QuickAction',
    'ReportType',
    'ValidationRule',
    'WorkflowFieldUpdate',
  ];
  const andList = (items: readonly string[]): string =>
    items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
  /** The types of the changed components but those given, as a line lists them. */
  const typesBut = (...left: string[]): string => andList(TYPES.filter((type) => !left.includes(type)));
  /** The changed components but those of the types given, in the order of the step, as a line lists them. */
  const changedBut = (...left: string[]): string =>
    andList(CHANGES.filter((one) => !left.includes(one.type)).map((one) => `${one.type} ${one.fullName}`));

  /**
   * The org holds each changed component as the repository does, or changed. A deploy that sends a component
   * otherwise says that it changed it and moves its date, but not the date of a validation rule, and moves the date of
   * the object `Invoice__c` with the first deploy only. It gives the object `Account` and the label the date of 1970.
   * What the real org says and does is what the run shows.
   */
  const movingOrg = (holdsChanged = false): void => {
    const held = new Map(CHANGED.map((id) => [id, holdsChanged]));
    let made = 0;
    metadata.modifiedAt.set('CustomObject:Account', '1970-01-01T00:00:00.000Z');
    metadata.modifiedAt.set('CustomLabel:Overdue_Notice', '1970-01-01T00:00:00.000Z');
    metadata.successesOf = (sent) =>
      CHANGES.map((one) => {
        const id = `${one.type}:${one.fullName}`;
        return {
          type: one.type,
          fullName: one.fullName,
          fileName: one.sentAs,
          created: false,
          changed: held.get(id) !== sentChanged.get(id)?.(sent),
        };
      });
    metadata.onDeploy = (sent) => {
      made += 1;
      for (const id of CHANGED) {
        const now = sentChanged.get(id)?.(sent) === true;
        if (held.get(id) === now) continue;
        held.set(id, now);
        if (!id.startsWith(STAYS) && !id.startsWith(UNDATED)) {
          metadata.modifiedAt.set(id, `2026-03-0${String(made)}T10:00:00.000Z`);
        }
      }
      if (made === 1) metadata.modifiedAt.set('CustomObject:Invoice__c', '2026-03-01T10:00:00.000Z');
    };
  };

  const shown = (text: string): string[] =>
    text
      .replace(/in \d+\.\d s/g, 'in N s')
      .replace(/took \d+\.\d s/, 'took N s')
      .replace(/after \d+ seconds/g, 'after N seconds')
      .replace(/Requests to the org: \d+/, 'Requests to the org: R')
      .split('\n');

  const HEAD = [
    'Which dates of change the listing of the test org moves when a component changes (decision records 0106, 0174 and 0176)',
    '- ApexClass InvoiceService (classes/InvoiceService.cls), code, a component of its own: a comment line is added at its end.',
    '- CustomField Invoice__c.Amount__c (objects/Invoice__c/fields/Amount__c.field-meta.xml), a field of a custom object: its label is changed.',
    '- CustomField Account.Credit_Limit__c (objects/Account/fields/Credit_Limit__c.field-meta.xml), a field of a standard object: its label is changed.',
    '- ValidationRule Invoice__c.Paid_Requires_Paid_Date (objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml), a part of an object that is not a field: its error message is changed.',
    '- LightningComponentBundle invoiceBadge (lwc/invoiceBadge/invoiceBadge.js), one file of a bundle of several files: a comment line is added at its end.',
    '- ApexTrigger InvoiceLineTrigger (triggers/InvoiceLineTrigger.trigger), code of a trigger: a comment line is added at its end.',
    '- ApexPage InvoiceList (pages/InvoiceList.page), the markup of a Visualforce page: a comment is added before `</apex:page>`.',
    '- ApexComponent InvoiceLinesTable (components/InvoiceLinesTable.component), the markup of a Visualforce component: a comment is added before `</apex:component>`.',
    '- AuraDefinitionBundle invoiceNudge (aura/invoiceNudge/invoiceNudgeController.js), the controller of an Aura component, one file of its bundle: a comment line is added before the end of its object.',
    '- CustomApplication Billing (applications/Billing.app-meta.xml), an application: its description is changed.',
    '- CustomLabel Overdue_Notice (labels/CustomLabels.labels-meta.xml), a label, a part of the file of the labels: its short description is changed.',
    '- CustomMetadata Billing_Rule.Default (customMetadata/Billing_Rule.Default.md-meta.xml), a record of a custom metadata type: its label is changed.',
    '- CustomPermission Approve_Large_Invoices (customPermissions/Approve_Large_Invoices.customPermission-meta.xml), a custom permission: its description is changed.',
    '- EmailTemplate Billing/Invoice_Overdue (email/Billing/Invoice_Overdue.email), the text of an email template in a folder: a line is added at the end of its text.',
    '- EmailFolder Billing (email/Billing.emailFolder-meta.xml), a folder of email templates: its name is changed.',
    '- ExternalCredential Billing_Gateway_Auth (externalCredentials/Billing_Gateway_Auth.externalCredential-meta.xml), an external credential: its description is changed.',
    '- FlexiPage Invoice_Record_Page (flexipages/Invoice_Record_Page.flexipage-meta.xml), a Lightning page: its description is changed.',
    '- GlobalValueSet Billing_Region (globalValueSets/Billing_Region.globalValueSet-meta.xml), a global value set: its description is changed.',
    '- NamedCredential Billing_Gateway (namedCredentials/Billing_Gateway.namedCredential-meta.xml), a named credential: its description is changed.',
    '- QuickAction Invoice__c.New_Line (quickActions/Invoice__c.New_Line.quickAction-meta.xml), a quick action of an object: its description is changed.',
    '- ReportType Invoices_with_Lines (reportTypes/Invoices_with_Lines.reportType-meta.xml), a report type: its description is changed.',
    '- WorkflowFieldUpdate Invoice_Line__c.Stamp_Tax_Code_Of_Invoice (workflows/Invoice_Line__c.workflow-meta.xml), a field update, a part of a file of workflow rules: its description is changed.',
    '- Profile Billing_Clerk (profiles/Billing_Clerk.profile-meta.xml), a profile, which gives access: its description is changed.',
    '- PermissionSet Invoice_Manager (permissionsets/Invoice_Manager.permissionset-meta.xml), a permission set that a group holds: its description is changed.',
    '- MutingPermissionSet Invoice_No_Create (mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml), a muting permission set that a group holds: its label is changed.',
    '- PermissionSetGroup Billing_Team (permissionsetgroups/Billing_Team.permissionsetgroup-meta.xml), the permission set group that holds them: its description is changed.',
    'Listed before the change in N s: 192 components of 47 types, 190 with a date of change.',
  ];

  it('changes a component of each type, lists the org three times, sends them back and says which dates moved', async () => {
    movingOrg();
    const { log, text } = collected();
    await measureDates(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);

    // Two deploys of the same components, made and without tests: changed, and as the repository holds them.
    expect(metadata.deploys).toHaveLength(2);
    const [changed, back] = metadata.deploys;
    if (changed === undefined || back === undefined) throw new Error('A deploy is missing.');
    for (const sent of [changed, back]) {
      expect(membersOf(sent.texts.get('package.xml') ?? '')).toEqual(SENT);
      expect(sent.options).toMatchObject({ testLevel: 'NoTestRun', rollbackOnError: 'true', singlePackage: 'true' });
      expect(sent.options['checkOnly']).toBeUndefined();
    }
    const repository = fixtureFiles();
    const note =
      '// Changed by the step "dates" or "refresh" of the live-org workflow, which sends the file back as the repository holds it.\n';
    for (const path of [
      'classes/InvoiceService.cls',
      'lwc/invoiceBadge/invoiceBadge.js',
      'triggers/InvoiceLineTrigger.trigger',
    ]) {
      expect(changed.texts.get(path)).toBe(`${repository.get(path)?.toString('utf8') ?? ''}${note}`);
      expect(back.texts.get(path)).toBe(repository.get(path)?.toString('utf8'));
    }
    // Each file that holds a change holds it in the first deploy only.
    for (const one of CHANGES) {
      expect(changed.texts.get(one.sentAs)).toContain(one.marker);
      expect(back.texts.get(one.sentAs)).not.toContain(one.marker);
    }
    expect(changed.texts.get('objects/Invoice__c.object')).toContain('<label>Amount (changed)</label>');
    expect(changed.texts.get('objects/Invoice__c.object')).toContain(
      '<errorMessage>A paid invoice needs a paid date (changed).</errorMessage>',
    );
    expect(changed.texts.get('objects/Account.object')).toContain('<label>Credit Limit (changed)</label>');
    // Aura reads its controller as one expression, so the comment stands inside it.
    expect(changed.texts.get('aura/invoiceNudge/invoiceNudgeController.js')).toBe(
      ['({', '    invoke: function () {', '        return Promise.resolve();', '    }', `    ${note}})`, ''].join('\n'),
    );
    expect(changed.texts.get('pages/InvoiceList.page')?.split('\n').slice(-4)).toEqual([
      '    </apex:pageBlock>',
      '    <!-- Changed by the step "dates" or "refresh" of the live-org workflow, which sends the file back as the repository holds it. -->',
      '</apex:page>',
      '',
    ]);
    expect(changed.texts.get('email/Billing/Invoice_Overdue.email')?.split('\n').slice(-4)).toEqual([
      '',
      '{!Organization.Name}',
      'Changed by the step "dates" or "refresh" of the live-org workflow, which sends the file back as the repository holds it.',
      '',
    ]);
    expect(changed.texts.get('email/Billing-meta.xml')).toContain('<name>Billing (changed)</name>');
    expect([...back.texts.values()].join('\n')).not.toMatch(/changed\)|Changed by the step/);
    // Of an object, only the changed parts are sent, and none of its own elements.
    for (const sent of [changed, back]) {
      const invoice = sent.texts.get('objects/Invoice__c.object') ?? '';
      expect(invoice.match(/^ {4}<\w+>/gm)).toEqual(['    <fields>', '    <validationRules>']);
      expect(invoice).not.toMatch(/sharingModel|nameField|deploymentStatus/);
      expect(sent.texts.get('objects/Account.object')?.match(/^ {4}<\w+>/gm)).toEqual(['    <fields>']);
    }
    expect(back.texts.get('objects/Invoice__c.object')).toContain('<label>Amount</label>');
    // Nothing else of the project is sent: each component with the files that are its own, and a bundle as a whole.
    expect(changed.files).toEqual(back.files);
    expect(back.files).toEqual([
      'applications/Billing.app',
      'aura/invoiceNudge/invoiceNudge.cmp',
      'aura/invoiceNudge/invoiceNudge.cmp-meta.xml',
      'aura/invoiceNudge/invoiceNudgeController.js',
      'classes/InvoiceService.cls',
      'classes/InvoiceService.cls-meta.xml',
      'components/InvoiceLinesTable.component',
      'components/InvoiceLinesTable.component-meta.xml',
      'customMetadata/Billing_Rule.Default.md',
      'customPermissions/Approve_Large_Invoices.customPermission',
      'email/Billing-meta.xml',
      'email/Billing/Invoice_Overdue.email',
      'email/Billing/Invoice_Overdue.email-meta.xml',
      'externalCredentials/Billing_Gateway_Auth.externalCredential',
      'flexipages/Invoice_Record_Page.flexipage',
      'globalValueSets/Billing_Region.globalValueSet',
      'labels/CustomLabels.labels',
      'lwc/invoiceBadge/invoiceBadge.html',
      'lwc/invoiceBadge/invoiceBadge.js',
      'lwc/invoiceBadge/invoiceBadge.js-meta.xml',
      'mutingpermissionsets/Invoice_No_Create.mutingpermissionset',
      'namedCredentials/Billing_Gateway.namedCredential',
      'objects/Account.object',
      'objects/Invoice__c.object',
      'package.xml',
      'pages/InvoiceList.page',
      'pages/InvoiceList.page-meta.xml',
      'permissionsetgroups/Billing_Team.permissionsetgroup',
      'permissionsets/Invoice_Manager.permissionset',
      'profiles/Billing_Clerk.profile',
      'quickActions/Invoice__c.New_Line.quickAction',
      'reportTypes/Invoices_with_Lines.reportType',
      'triggers/InvoiceLineTrigger.trigger',
      'triggers/InvoiceLineTrigger.trigger-meta.xml',
      'workflows/Invoice_Line__c.workflow',
    ]);

    expect(shown(text())).toEqual([
      ...HEAD,
      'The deploy of the changed files ended as Succeeded after N seconds.',
      'Components sent: 29. Salesforce counted 26, deployed 26 and found errors in 0.',
      'Of the components Salesforce accepted, 0 are new in the org, 26 were changed, and 0 were as they are.',
      'Listed after the change in N s: 192 components of 47 types, 190 with a date of change.',
      'The deploy of the files as the repository holds them ended as Succeeded after N seconds.',
      'Components sent: 29. Salesforce counted 26, deployed 26 and found errors in 0.',
      'Of the components Salesforce accepted, 0 are new in the org, 26 were changed, and 0 were as they are.',
      'Listed after the files were sent back in N s: 192 components of 47 types, 190 with a date of change.',
      '',
      'From the listing before to the one after the change: 25 dates moved.',
      'TYPE                      LISTED  DATED  MOVED  NAMED  NEW ID  NEW  GONE',
      'ApexClass                 36      36     1      1      0       0    0',
      'ApexComponent             1       1      1      1      0       0    0',
      'ApexPage                  2       2      1      1      0       0    0',
      'ApexTrigger               3       3      1      1      0       0    0',
      'AuraDefinitionBundle      2       2      1      1      0       0    0',
      'CustomApplication         1       1      1      1      0       0    0',
      'CustomField               62      62     2      2      0       0    0',
      'CustomMetadata            7       7      1      1      0       0    0',
      'CustomObject              8       7      1      1      0       0    0',
      'CustomPermission          1       1      1      1      0       0    0',
      'EmailFolder               1       1      1      1      0       0    0',
      'EmailTemplate             2       2      1      1      0       0    0',
      'ExternalCredential        1       1      1      1      0       0    0',
      'FlexiPage                 1       1      1      1      0       0    0',
      'GlobalValueSet            1       1      1      1      0       0    0',
      'LightningComponentBundle  2       2      1      1      0       0    0',
      'MutingPermissionSet       1       1      1      1      0       0    0',
      'NamedCredential           1       1      1      1      0       0    0',
      'PermissionSet             2       2      1      1      0       0    0',
      'PermissionSetGroup        1       1      1      1      0       0    0',
      'Profile                   1       1      1      1      0       0    0',
      'QuickAction               1       1      1      1      0       0    0',
      'ReportType                4       4      1      1      0       0    0',
      'WorkflowFieldUpdate       3       3      1      1      0       0    0',
      'Components of the fixture project and its objects whose date moved: ApexClass InvoiceService, ApexComponent InvoiceLinesTable, ApexPage InvoiceList, ApexTrigger InvoiceLineTrigger, AuraDefinitionBundle invoiceNudge, CustomApplication Billing, CustomField Account.Credit_Limit__c, CustomField Invoice__c.Amount__c, CustomMetadata Billing_Rule.Default, CustomObject Invoice__c, CustomPermission Approve_Large_Invoices, EmailFolder Billing, EmailTemplate Billing/Invoice_Overdue, ExternalCredential Billing_Gateway_Auth, FlexiPage Invoice_Record_Page, GlobalValueSet Billing_Region, LightningComponentBundle invoiceBadge, MutingPermissionSet Invoice_No_Create, NamedCredential Billing_Gateway, PermissionSet Invoice_Manager, PermissionSetGroup Billing_Team, Profile Billing_Clerk, QuickAction Invoice__c.New_Line, ReportType Invoices_with_Lines and WorkflowFieldUpdate Invoice_Line__c.Stamp_Tax_Code_Of_Invoice.',
      'From the listing after the change to the one after the files were sent back: 24 dates moved.',
      'TYPE                      LISTED  DATED  MOVED  NAMED  NEW ID  NEW  GONE',
      'ApexClass                 36      36     1      1      0       0    0',
      'ApexComponent             1       1      1      1      0       0    0',
      'ApexPage                  2       2      1      1      0       0    0',
      'ApexTrigger               3       3      1      1      0       0    0',
      'AuraDefinitionBundle      2       2      1      1      0       0    0',
      'CustomApplication         1       1      1      1      0       0    0',
      'CustomField               62      62     2      2      0       0    0',
      'CustomMetadata            7       7      1      1      0       0    0',
      'CustomPermission          1       1      1      1      0       0    0',
      'EmailFolder               1       1      1      1      0       0    0',
      'EmailTemplate             2       2      1      1      0       0    0',
      'ExternalCredential        1       1      1      1      0       0    0',
      'FlexiPage                 1       1      1      1      0       0    0',
      'GlobalValueSet            1       1      1      1      0       0    0',
      'LightningComponentBundle  2       2      1      1      0       0    0',
      'MutingPermissionSet       1       1      1      1      0       0    0',
      'NamedCredential           1       1      1      1      0       0    0',
      'PermissionSet             2       2      1      1      0       0    0',
      'PermissionSetGroup        1       1      1      1      0       0    0',
      'Profile                   1       1      1      1      0       0    0',
      'QuickAction               1       1      1      1      0       0    0',
      'ReportType                4       4      1      1      0       0    0',
      'WorkflowFieldUpdate       3       3      1      1      0       0    0',
      'Components of the fixture project and its objects whose date moved: ApexClass InvoiceService, ApexComponent InvoiceLinesTable, ApexPage InvoiceList, ApexTrigger InvoiceLineTrigger, AuraDefinitionBundle invoiceNudge, CustomApplication Billing, CustomField Account.Credit_Limit__c, CustomField Invoice__c.Amount__c, CustomMetadata Billing_Rule.Default, CustomPermission Approve_Large_Invoices, EmailFolder Billing, EmailTemplate Billing/Invoice_Overdue, ExternalCredential Billing_Gateway_Auth, FlexiPage Invoice_Record_Page, GlobalValueSet Billing_Region, LightningComponentBundle invoiceBadge, MutingPermissionSet Invoice_No_Create, NamedCredential Billing_Gateway, PermissionSet Invoice_Manager, PermissionSetGroup Billing_Team, Profile Billing_Clerk, QuickAction Invoice__c.New_Line, ReportType Invoices_with_Lines and WorkflowFieldUpdate Invoice_Line__c.Stamp_Tax_Code_Of_Invoice.',
      '',
      'ApexClass InvoiceService (code, a component of its own): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'CustomField Invoice__c.Amount__c (a field of a custom object): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'CustomField Account.Credit_Limit__c (a field of a standard object): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'ValidationRule Invoice__c.Paid_Requires_Paid_Date (a part of an object that is not a field): its date did not move with the change, and did not move with the files sent back. Salesforce says each deploy changed it.',
      'LightningComponentBundle invoiceBadge (one file of a bundle of several files): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'ApexTrigger InvoiceLineTrigger (code of a trigger): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'ApexPage InvoiceList (the markup of a Visualforce page): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'ApexComponent InvoiceLinesTable (the markup of a Visualforce component): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'AuraDefinitionBundle invoiceNudge (the controller of an Aura component, one file of its bundle): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'CustomApplication Billing (an application): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'CustomLabel Overdue_Notice (a label, a part of the file of the labels): its date is not known for either deploy, since the org gives it no date of change. Salesforce says each deploy changed it.',
      'CustomMetadata Billing_Rule.Default (a record of a custom metadata type): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'CustomPermission Approve_Large_Invoices (a custom permission): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'EmailTemplate Billing/Invoice_Overdue (the text of an email template in a folder): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'EmailFolder Billing (a folder of email templates): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'ExternalCredential Billing_Gateway_Auth (an external credential): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'FlexiPage Invoice_Record_Page (a Lightning page): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'GlobalValueSet Billing_Region (a global value set): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'NamedCredential Billing_Gateway (a named credential): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'QuickAction Invoice__c.New_Line (a quick action of an object): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'ReportType Invoices_with_Lines (a report type): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'WorkflowFieldUpdate Invoice_Line__c.Stamp_Tax_Code_Of_Invoice (a field update, a part of a file of workflow rules): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'Profile Billing_Clerk (a profile, which gives access): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'PermissionSet Invoice_Manager (a permission set that a group holds): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'MutingPermissionSet Invoice_No_Create (a muting permission set that a group holds): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'PermissionSetGroup Billing_Team (the permission set group that holds them): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
      'CustomObject Invoice__c, the object of a changed part: its date moved with the change, and did not move with the files sent back. Salesforce does not name it for either deploy.',
      'CustomObject Account, the object of a changed part: its date is not known for either deploy, since the org gives it no date of change. Salesforce does not name it for either deploy.',
      'Workflow Invoice_Line__c, the workflow rules of an object, of a changed field update: its date did not move with the change, and did not move with the files sent back. Salesforce does not name it for either deploy.',
      'CustomLabels CustomLabels, the labels of the org, of a changed label: its date did not move with the change, and did not move with the files sent back. Salesforce does not name it for either deploy.',
      '',
      'Of the types of the changed components: the date moved with both deploys for ApexClass, ApexComponent, ApexPage, ApexTrigger, AuraDefinitionBundle, CustomApplication, CustomField, CustomMetadata, CustomPermission, EmailFolder, EmailTemplate, ExternalCredential, FlexiPage, GlobalValueSet, LightningComponentBundle, MutingPermissionSet, NamedCredential, PermissionSet, PermissionSetGroup, Profile, QuickAction, ReportType and WorkflowFieldUpdate; the date did not move with a deploy that changed it for ValidationRule; the org gives no date of change for CustomLabel.',
      'Requests to the org: R. The step took N s.',
      '::warning::The date of ValidationRule Invoice__c.Paid_Requires_Paid_Date did not move with a deploy that changed it. Record 0106 retrieves such a type every time.',
    ]);
    // No date of the org is printed.
    expect(text()).not.toMatch(/\d{4}-\d\d-\d\dT/);
    expectNoSecret(text());
  });

  it('says that a date is not known where a listing does not hold its type, and fails', async () => {
    movingOrg();
    // The org refuses to list the files of workflow rules in each listing: only their line is not known.
    metadata.failing.add('Workflow');
    const moving = metadata.onDeploy;
    let made = 0;
    metadata.onDeploy = (sent) => {
      moving?.(sent);
      made += 1;
      // The org refuses to list the classes after the change only.
      if (made === 1) metadata.failing.add('ApexClass');
      else metadata.failing.delete('ApexClass');
    };
    const { log, text } = collected();
    await measureDates(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(2);
    const lines = shown(text());
    expect(lines.filter((line) => line.startsWith('Listed '))).toEqual([
      'Listed before the change in N s: 190 components of 47 types, 188 with a date of change. The org refused to list Workflow.',
      'Listed after the change in N s: 154 components of 47 types, 152 with a date of change. The org refused to list ApexClass and Workflow.',
      'Listed after the files were sent back in N s: 190 components of 47 types, 188 with a date of change. The org refused to list Workflow.',
    ]);
    // The classes are not compared, rather than gone and new again.
    expect(lines.filter((line) => line.startsWith('ApexClass '))).toEqual([
      'ApexClass                 refused  -      -      -      -       -    -',
      'ApexClass                 refused  -      -      -      -       -    -',
      'ApexClass InvoiceService (code, a component of its own): its date is not known for either deploy, since the org refused to list its type. Salesforce says each deploy changed it.',
    ]);
    expect(lines.filter((line) => line.startsWith('Not compared'))).toEqual([
      'Not compared, since the org refused to list them in one of the two listings: ApexClass and Workflow.',
      'Not compared, since the org refused to list them in one of the two listings: ApexClass and Workflow.',
    ]);
    expect(lines).toContain(
      'Workflow Invoice_Line__c, the workflow rules of an object, of a changed field update: its date is not known for either deploy, since the org refused to list its type. Salesforce does not name it for either deploy.',
    );
    expect(lines.slice(-4)).toEqual([
      `Of the types of the changed components: the date moved with both deploys for ${typesBut('ApexClass', 'CustomLabel', 'ValidationRule')}; the date did not move with a deploy that changed it for ValidationRule; the org gives no date of change for CustomLabel; the date is not known for ApexClass.`,
      'Requests to the org: R. The step took N s.',
      '::warning::The date of ValidationRule Invoice__c.Paid_Requires_Paid_Date did not move with a deploy that changed it. Record 0106 retrieves such a type every time.',
      '::error::The date of ApexClass InvoiceService is not measured for both deploys, so this run does not say whether it moves with a change. Run the step again.',
    ]);
    expect(text()).not.toMatch(/\d{4}-\d\d-\d\dT/);
  });

  it('says what the first two listings show where the last one fails, and fails', async () => {
    movingOrg();
    const moving = metadata.onDeploy;
    let made = 0;
    metadata.onDeploy = (sent) => {
      moving?.(sent);
      made += 1;
      if (made === 2) {
        mock.intercept = (request) =>
          request.body.includes('describeMetadata')
            ? soapFault('REQUEST_LIMIT_EXCEEDED', 'TotalRequests Limit exceeded.')
            : undefined;
      }
    };
    const { log, text } = collected();
    await measureDates(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(2);
    const lines = shown(text());
    expect(lines).toContain(
      '::error::The org could not be listed after the files were sent back (REQUEST_LIMIT_EXCEEDED).',
    );
    expect(lines.filter((line) => line.startsWith('From the listing'))).toEqual([
      'From the listing before to the one after the change: 25 dates moved.',
    ]);
    const after = lines.slice(
      lines.indexOf(
        'ApexClass InvoiceService (code, a component of its own): its date moved with the change, and is not known for the files sent back, since the org was not listed then. Salesforce says each deploy changed it.',
      ),
    );
    expect(after.slice(-5)).toEqual([
      '',
      `Of the types of the changed components: the date did not move with a deploy that changed it for ValidationRule; the date is not known for ${typesBut('ValidationRule')}.`,
      'Requests to the org: R. The step took N s.',
      '::warning::The date of ValidationRule Invoice__c.Paid_Requires_Paid_Date did not move with a deploy that changed it. Record 0106 retrieves such a type every time.',
      `::error::The date of ${changedBut('ValidationRule')} is not measured for both deploys, so this run does not say whether it moves with a change. Run the step again.`,
    ]);
  });

  it('says that a deploy does not show whether a date moves where Salesforce says it left the component as it was, and warns', async () => {
    // A run that stopped between the two deploys left the components changed in the org.
    movingOrg(true);
    const { log, text } = collected();
    await measureDates(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    const lines = shown(text());
    expect(lines).toContain(
      'Of the components Salesforce accepted, 0 are new in the org, 0 were changed, and 26 were as they are.',
    );
    expect(lines).toContain(
      'ApexClass InvoiceService (code, a component of its own): its date is not known for the change, since Salesforce says the deploy left it as it was, and moved with the files sent back. Salesforce says the first deploy left it as it was, and says the second changed it.',
    );
    expect(lines.slice(-4)).toEqual([
      `Of the types of the changed components: the date did not move with a deploy that changed it for ValidationRule; the org gives no date of change for CustomLabel; Salesforce says a deploy left the component as it was for ${typesBut('CustomLabel', 'ValidationRule')}.`,
      'Requests to the org: R. The step took N s.',
      '::warning::The date of ValidationRule Invoice__c.Paid_Requires_Paid_Date did not move with a deploy that changed it. Record 0106 retrieves such a type every time.',
      `::warning::Salesforce says that a deploy left ${changedBut('CustomLabel', 'ValidationRule')} as they were, so this run does not show whether their dates move with a change, and a refresh does not take such a type over. Run the step again where an earlier run stopped between its two deploys.`,
    ]);
    // The org holds the components as the repository does now.
    expect([...(metadata.deploys[1]?.texts.values() ?? [])].join('\n')).not.toMatch(/changed\)/);
  });

  it('gives a type the verdict of the component of it that says the most, and a date that is there once none', async () => {
    movingOrg();
    // One of the two fields keeps its date, and the label has none before the change only.
    metadata.modifiedAt.set('CustomField:Account.Credit_Limit__c', '2026-01-01T00:00:00.000Z');
    const moving = metadata.onDeploy;
    let made = 0;
    metadata.onDeploy = (sent) => {
      moving?.(sent);
      made += 1;
      metadata.modifiedAt.set('CustomField:Account.Credit_Limit__c', '2026-01-01T00:00:00.000Z');
      metadata.modifiedAt.set('CustomLabel:Overdue_Notice', `2026-03-0${String(made)}T10:00:00.000Z`);
    };
    const { log, text } = collected();
    await measureDates(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    const lines = shown(text());
    expect(lines).toContain(
      'CustomField Invoice__c.Amount__c (a field of a custom object): its date moved with the change, and moved with the files sent back. Salesforce says each deploy changed it.',
    );
    expect(lines).toContain(
      'CustomLabel Overdue_Notice (a label, a part of the file of the labels): its date is not known for the change, since the org gives it no date of change, and moved with the files sent back. Salesforce says each deploy changed it.',
    );
    expect(lines.slice(-4)).toEqual([
      `Of the types of the changed components: the date moved with both deploys for ${typesBut('CustomField', 'CustomLabel', 'ValidationRule')}; the date did not move with a deploy that changed it for CustomField and ValidationRule; the date is not known for CustomLabel.`,
      'Requests to the org: R. The step took N s.',
      '::warning::The date of CustomField Account.Credit_Limit__c and ValidationRule Invoice__c.Paid_Requires_Paid_Date did not move with a deploy that changed them. Record 0106 retrieves such a type every time.',
      '::error::The date of CustomLabel Overdue_Notice is not measured for both deploys, so this run does not say whether it moves with a change. Run the step again.',
    ]);
  });

  it('counts the dates that moved, names no component outside the fixture project, and leaves out refused types', () => {
    const listing = (items: [string, string | null, string | null][], refused: string[] = []): Listing => ({
      items: new Map(items.map(([id, at, key]) => [id, { type: id.slice(0, id.indexOf(':')), id: key, at }])),
      refused: new Set(refused),
    });
    const before = listing(
      [
        ['ApexClass:InvoiceService', '2026-01-01T00:00:00.000Z', '01p1'],
        ['ApexClass:SecretPlan', '2026-01-01T00:00:00.000Z', '01p2'],
        ['Layout:Gone-Layout', null, '00h1'],
        ['ApexTrigger:Secret', '2026-01-01T00:00:00.000Z', '01q1'],
      ],
      [],
    );
    const after = listing(
      [
        ['ApexClass:InvoiceService', '2026-01-01T00:00:00.000Z', '01p9'],
        ['ApexClass:SecretPlan', '2026-03-01T00:00:00.000Z', '01p2'],
        ['CustomObject:Secret__c', '2026-03-01T00:00:00.000Z', '01I1'],
      ],
      ['ApexTrigger'],
    );
    const moves = movesOf(before, after);
    expect(moves.moved).toEqual(['ApexClass:SecretPlan']);
    expect(
      moveLines(
        publicLog(() => undefined),
        'From one to the other',
        moves,
        (id) => id === 'ApexClass:InvoiceService',
      ),
    ).toEqual([
      'From one to the other: 1 date moved.',
      'TYPE          LISTED   DATED  MOVED  NAMED  NEW ID  NEW  GONE',
      'ApexClass     2        2      1      0      1       0    0',
      'ApexTrigger   refused  -      -      -      -       -    -',
      'CustomObject  1        1      0      0      0       1    0',
      'Layout        0        0      0      0      0       0    1',
      'Not compared, since the org refused to list them in one of the two listings: ApexTrigger.',
      'Other components whose date moved: 1. Their names are not shown.',
    ]);
    const same = listing([...after.items].map(([id, one]) => [id, one.at, one.id]));
    expect(
      moveLines(
        publicLog(() => undefined),
        'Nothing',
        movesOf(same, same),
        () => true,
      ),
    ).toEqual(['Nothing: no date moved, and no component is new or gone.']);

    // Of more than 40 names, 40 are shown.
    const many = Array.from({ length: 42 }, (_, index) => `ApexClass:C${String(index).padStart(2, '0')}`);
    const lines = moveLines(
      publicLog(() => undefined),
      'Many',
      movesOf(
        listing(many.map((id) => [id, '2026-01-01T00:00:00.000Z', id])),
        listing(many.map((id) => [id, '2026-02-01T00:00:00.000Z', id])),
      ),
      () => true,
    );
    expect(lines.at(-1)).toMatch(/: ApexClass C00, .*, ApexClass C39 and 2 more\.$/);
  });

  it('sends the files back where the change is refused, and fails', async () => {
    movingOrg();
    metadata.problemsOf = (sent) =>
      [...sent.texts.values()].some((one) => one.includes('(changed)'))
        ? [
            {
              type: 'CustomField',
              fullName: 'Invoice__c.Amount__c',
              fileName: 'objects/Invoice__c.object',
              problem: 'Something Salesforce never said before',
            },
          ]
        : [];
    const { log, text } = collected();
    await measureDates(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(2);
    expect([...(metadata.deploys[1]?.texts.values() ?? [])].join('\n')).not.toMatch(/changed\)/);
    const lines = shown(text());
    expect(lines).toContain('::error::The deploy of the changed files ended as Failed after N seconds.');
    expect(lines).toContain('1. CustomField Invoice__c.Amount__c, file objects/Invoice__c.object');
    expect(lines.slice(-4)).toEqual([
      'The deploy of the files as the repository holds them ended as Succeeded after N seconds.',
      'Components sent: 29. Salesforce counted 26, deployed 26 and found errors in 0.',
      'Of the components Salesforce accepted, 0 are new in the org, 0 were changed, and 26 were as they are.',
      'The files are in the test org as the repository holds them. Nothing was measured.',
    ]);
    // The org was listed once, before the change.
    expect(lines.filter((line) => line.startsWith('Listed '))).toHaveLength(1);
    expectNoSecret(text());
  });

  it('says whether the org may hold the changed files where the files sent back are refused or not seen to end', async () => {
    metadata.problemsOf = () => [
      { type: 'ApexClass', fullName: 'InvoiceService', fileName: 'classes/InvoiceService.cls', problem: 'Nope' },
    ];
    const refused = collected();
    await measureDates(refused.log, { env: environment(), pollMs: 5 });
    expect(refused.log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(2);
    expect(refused.text().split('\n').at(-1)).toBe(
      'The deploy of the changed files was refused as a whole, so the test org holds the files as the repository does.',
    );

    // Neither deploy is seen to end: the second is sent all the same.
    metadata.problemsOf = null;
    metadata.deploys.length = 0;
    metadata.pollsBeforeDone = 1_000_000;
    const unseen = collected();
    await measureDates(unseen.log, { env: environment(), pollMs: 5, deployMs: 200 });
    expect(unseen.log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(2);
    const lines = unseen.text().split('\n');
    expect(lines.filter((line) => line.includes('did not end within'))).toHaveLength(2);
    expect(lines.at(-1)).toBe(
      '::error::The test org may still hold the changed files. Deploy the fixture project again (the step "deploy").',
    );
    expect(lines.filter((line) => line.startsWith('Listed '))).toHaveLength(1);
  });

  it('sends nothing where the org does not list the changed components or refuses their types', async () => {
    metadata.unlistedParents.add('ApexClass:InvoiceService');
    const unlisted = collected();
    await measureDates(unlisted.log, { env: environment(), pollMs: 5 });
    expect(unlisted.log.failed).toBe(true);
    expect(unlisted.text().split('\n').at(-1)).toBe(
      '::error::The org does not list ApexClass InvoiceService. Nothing was sent: deploy the fixture project first.',
    );

    metadata.unlistedParents.delete('ApexClass:InvoiceService');
    metadata.failing.add('ApexClass');
    metadata.failing.add('CustomObject');
    const refused = collected();
    await measureDates(refused.log, { env: environment(), pollMs: 5 });
    expect(refused.log.failed).toBe(true);
    expect(refused.text().split('\n').at(-1)).toBe(
      '::error::The org refused to list ApexClass and CustomObject, so the dates of the changed components cannot be compared. Nothing was sent.',
    );
    expect(metadata.deploys).toEqual([]);
  });

  it('sends nothing late, and sends the files back at once where the listing after the change would end late', async () => {
    movingOrg();
    const late = collected();
    await measureDates(late.log, { env: environment(), pollMs: 5, sendUntilMs: 0 });
    expect(late.log.failed).toBe(true);
    expect(late.text().split('\n').at(-1)).toBe(
      '::error::Nothing was sent: 0 minutes have passed since the start of the step, and the two deploys need the rest of its time limit.',
    );
    expect(metadata.deploys).toEqual([]);

    const unlisted = collected();
    await measureDates(unlisted.log, { env: environment(), pollMs: 5, listUntilMs: 0 });
    expect(unlisted.log.failed).toBe(true);
    expect(metadata.deploys).toHaveLength(2);
    const lines = shown(unlisted.text());
    expect(lines).toContain(
      '::error::Not listed after the change: 0 minutes have passed since the start of the step, and the files have to be sent back within its time limit.',
    );
    expect(lines.at(-1)).toBe('The files are in the test org as the repository holds them. Nothing was measured.');
    expect(lines.filter((line) => line.startsWith('Listed '))).toHaveLength(1);
  });

  it('says which secrets are missing and sends nothing, and with codes only that the login failed', async () => {
    const missing = collected();
    await measureDates(missing.log, { env: { ...environment(), ORGLENS_JWT_TEST_ORG_KEY: '' } });
    expect(missing.log.failed).toBe(true);
    expect(missing.text().split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');
    expect(mock.requests).toEqual([]);

    mock.key = null;
    const refused = collected();
    await measureDates(refused.log, { env: environment() });
    expect(refused.log.failed).toBe(true);
    expect(refused.text()).toBe(
      [
        '::error::Nothing was sent, because the login to the test org failed: LOGIN_FAILED (JWT_REJECTED).',
        'The message is not shown here. docs/cli.md lists the codes.',
      ].join('\n'),
    );
    expect(metadata.deploys).toEqual([]);
  });

  it('makes the changed files from the project, each changed in one place, and of an object only the changed parts', async () => {
    // One component of each type of the project that a refresh could take over or that gives access, and two fields.
    expect(CHANGED).toEqual([
      'ApexClass:InvoiceService',
      'ApexComponent:InvoiceLinesTable',
      'ApexPage:InvoiceList',
      'ApexTrigger:InvoiceLineTrigger',
      'AuraDefinitionBundle:invoiceNudge',
      'CustomApplication:Billing',
      'CustomField:Account.Credit_Limit__c',
      'CustomField:Invoice__c.Amount__c',
      'CustomLabel:Overdue_Notice',
      'CustomMetadata:Billing_Rule.Default',
      'CustomPermission:Approve_Large_Invoices',
      'EmailFolder:Billing',
      'EmailTemplate:Billing/Invoice_Overdue',
      'ExternalCredential:Billing_Gateway_Auth',
      'FlexiPage:Invoice_Record_Page',
      'GlobalValueSet:Billing_Region',
      'LightningComponentBundle:invoiceBadge',
      'MutingPermissionSet:Invoice_No_Create',
      'NamedCredential:Billing_Gateway',
      'PermissionSet:Invoice_Manager',
      'PermissionSetGroup:Billing_Team',
      'Profile:Billing_Clerk',
      'QuickAction:Invoice__c.New_Line',
      'ReportType:Invoices_with_Lines',
      'ValidationRule:Invoice__c.Paid_Requires_Paid_Date',
      'WorkflowFieldUpdate:Invoice_Line__c.Stamp_Tax_Code_Of_Invoice',
    ]);
    expect([...new Set(CHANGES.map((one) => one.type))].sort()).toEqual(TYPES);
    // The manifest names them, the folder as a template, and the file of labels and the file of workflow rules with
    // the other parts in it.
    expect(SENT.filter((id) => !CHANGED.includes(id))).toEqual([
      'CustomLabels:CustomLabels',
      'EmailTemplate:Billing',
      'Workflow:Invoice_Line__c',
      'WorkflowRule:Invoice_Line__c.Stamp_When_Billed',
    ]);
    const repository = fixtureFiles();
    for (const one of CHANGES) {
      const text = repository.get(one.path)?.toString('utf8');
      expect(text).toBeDefined();
      expect(one.change(text ?? '')).not.toBe(text);
    }
    const { changed, back, entries } = await changeZips();
    expect(changed.equals(back)).toBe(false);
    expect([...entries].sort()).toContain('package.xml');
    // The step "refresh" sends them but the permission sets and their group, and its manifest names no more.
    expect(CHANGED.filter((id) => !REFRESH_CHANGES.some((one) => `${one.type}:${one.fullName}` === id))).toEqual([
      'MutingPermissionSet:Invoice_No_Create',
      'PermissionSet:Invoice_Manager',
      'PermissionSetGroup:Billing_Team',
    ]);
    expect(SENT.filter((id) => !sentOf(REFRESH_CHANGES).includes(id))).toEqual([
      'MutingPermissionSet:Invoice_No_Create',
      'PermissionSet:Invoice_Manager',
      'PermissionSetGroup:Billing_Team',
    ]);
    const refreshZips = await changeZips(REFRESH_CHANGES);
    const refreshed = await JSZip.loadAsync(refreshZips.changed);
    expect(Object.keys(refreshed.files).filter((path) => /permissionset/i.test(path))).toEqual([]);

    const object = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<CustomObject xmlns="http://soap.sforce.com/2006/04/metadata">',
      '    <label>Invoice</label>',
      '    <fields>',
      '        <fullName>Amount__c</fullName>',
      '        <label>Amount</label>',
      '    </fields>',
      '    <fields>',
      '        <fullName>Other__c</fullName>',
      '    </fields>',
      '    <sharingModel>ReadWrite</sharingModel>',
      '</CustomObject>',
      '',
    ].join('\n');
    expect(partsOnly(object, ['Amount__c', 'Other__c'])).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<CustomObject xmlns="http://soap.sforce.com/2006/04/metadata">',
        '    <fields>',
        '        <fullName>Amount__c</fullName>',
        '        <label>Amount</label>',
        '    </fields>',
        '    <fields>',
        '        <fullName>Other__c</fullName>',
        '    </fields>',
        '</CustomObject>',
        '',
      ].join('\n'),
    );
    expect(() => partsOnly(object, ['Amount__c'])).toThrow('does not hold its changed parts');
  });
});

// A test here reads the mock org up to four times, and each reading also takes a snapshot of the fixture project and
// holds the org against it. A test with three readings took 20.6 seconds on a macOS runner of CI and 30 seconds on a
// Windows one, so these tests get 60 seconds on every platform.
describe('reading the test org', { timeout: 60_000 }, () => {
  /** The query for every row, with which a reading of the Dependency API starts (decision record 0069). */
  const everyRow = (soql: string): boolean => soql.endsWith(' FROM MetadataComponentDependency');
  /**
   * The requests a snapshot of the mock org sends to the Tooling API for the rows, which it gives in one page each:
   * the query for every row, one for each of the 17 types that are known to refer and of the 2 others the rows
   * show, a record of a custom metadata type and a field set, and one for the rest. The number is written out, so
   * that a reading that asks more is seen here.
   */
  const OF_ROWS = 21;
  /** With them, the two queries for the versions of the flows: `FlowDefinition`, then `Flow`. */
  const OF_SNAPSHOT = OF_ROWS + 2;
  /** A condition that only a part of a type asks with: on the type of the target, or on the ids of components. */
  const ofPart = (soql: string): boolean => / WHERE .*\b(?:RefMetadataComponentType|MetadataComponentId) /.test(soql);
  /**
   * From the third reading on, which is the reading in parts, the org gives its first row only with the query for
   * every row: every query with a condition lacks it.
   */
  const losesARow = (): void => {
    const answer = dependencies.answer.bind(dependencies);
    const lost = dependencies.rows[0] ?? {};
    dependencies.answer = (soql, meta) => {
      const answered = answer(soql, meta);
      if (dependencies.queries.filter(everyRow).length < 3 || !soql.includes(' WHERE ')) return answered;
      const body = JSON.parse(answered.body) as { records: Record<string, string | null>[] };
      const records = body.records.filter(
        (row) =>
          row['MetadataComponentId'] !== lost['MetadataComponentId'] ||
          row['RefMetadataComponentId'] !== lost['RefMetadataComponentId'],
      );
      return {
        status: 200,
        body: JSON.stringify({ ...body, records, size: records.length, totalSize: records.length }),
      };
    };
  };

  it('says of a file the analysis could not read as XML where it lies and the form of its text, and no name', async () => {
    // The file of metadata of a Lightning web component that is not closed, which the analysis cannot read, and one that
    // holds only `(hidden)`, as Salesforce hands it out for a component of a managed package, which is not read and is
    // a warning (decision record 0189).
    metadata.extraFiles.set('lwc/satchelCase/satchelCase.js-meta.xml', '<LightningComponentBundle>\n');
    metadata.extraFiles.set('lwc/satchelCard/satchelCard.js-meta.xml', '(hidden)');
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(output).toContain('- error XML_MALFORMED: 1 observation\n');
    // The step counts the files that hold it, as it counts the files of any issue about several of them.
    expect(output).toContain('- warning CODE_HIDDEN: 1 observation, about 1 components, files or remarks\n');
    expect(output).toContain(
      '\nWhat the analysis could not read as XML:\n- 1 time: XML_MALFORMED in lwc, 2 levels deep, a name that ends in .js-meta.xml, line 2, column 1. In everyday words: The file … before the element … is …. Its text: the file starts with "<" (27 bytes, 2 lines).\n',
    );
    expect(output).not.toMatch(/satchel/i);
    expectNoSecret(output);
  });

  it('takes a snapshot and says in numbers what it holds, with the fixture project found in it', async () => {
    const { log, text } = collected();
    const tmp = dirs.next();
    await readOrg(log, { env: environment(), tmp });
    // The workspace with the files of the org is gone.
    expect(readdirSync(tmp)).toEqual([]);
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain(
      'Components: 192 listed by the org, 192 of them retrieved, 0 retrieved that the org had not listed, 0 of a package with a namespace.',
    );
    expect(output).toContain('logged in. The org is read with API version 66.0.');
    expect(output).toMatch(/The snapshot of the test org is complete\. It took \d+\.\d s: /);
    expect(output).toMatch(/Requests to the Metadata API: [1-9]\d*\. Largest memory of the process: \d+ MB\./);
    expect(output).toMatch(/Retrieves: 1 chunk, 1 stored, 0 failed, 0 not ended\. Started more than once: 0\./);
    expect(output).toMatch(/^ApexClass +36 +36 +ok$/m);
    expect(output).toMatch(/^CustomField +62 +62 +ok$/m);
    expect(output).toMatch(/^CustomLabel +1 +1 +ok$/m);
    expect(output).toMatch(/^GlobalValueSet +1 +1 +ok$/m);
    expect(output).toMatch(/^Layout +1 +1 +ok$/m);
    // The path of a flow, the write of a list of `SObject` and the 7 names in texts of Apex that are not known, which
    // the answer key calls unknown (`helpers/known-gap.ts`), and the note that the profile, the permission sets, the
    // group and the muting permission set were retrieved again, and came back whole (decision record 0126).
    expect(output).toContain(
      'Observations: 10.\n- info ACCESS_RETRIEVED: 1 observation\n- warning PATH_NOT_FOLLOWED: 9 observations\n',
    );
    expect(output).toMatch(
      /\nThe retrieve of the access components \(decision record 0126\): 5 of the four types with 62 components they can give access to and 10 definitions of flows, in 1 retrieve and \d+\.\d s\. Of the 5 the snapshot holds, 5 came back whole\. Translations \(decision record 0161\): 0 listed, 0 held, 0 came back with what they translate\. Settings of profiles \(decision record 0178\): 0 listed, 0 held, 0 came back with the profiles\.\n/,
    );
    expect(output).toMatch(
      /After \d+\.\d s: 5 profiles, permission sets and groups are retrieved again, with 62 components they can give access to\./,
    );
    const components = fixtureComponents().length;
    expect(output).toContain(
      `Fixture project: ${String(components)} components. Listed by the org: ${String(components)}. Retrieved: ${String(components)}.`,
    );
    const files = fixtureFiles().size;
    // The mock org hands a file out as the Salesforce library writes it, which writes a quote as a reference.
    expect(output).toContain(
      `Files of the fixture project: ${String(files)}. In the snapshot: ${String(files)}. The same byte for byte: ${String(files - 10)}. Different: 10.`,
    );
    // What they mean is the same.
    expect(output).toContain(
      `The same: ${String(files)}. The same but for defaults the table of the engine explains: 0. Different only by the user of the outbound message, which the tool of the tests changes on the way: 0. Different only by entries the snapshot reads in part: 0. Different otherwise: 0.`,
    );
    // Held against a snapshot of the project by the comparison of the engine, each component of the project is the
    // same. The org holds the files of two standard objects of which the project holds fields, and the definitions.
    expect(output).toMatch(
      /^The comparison is complete\.\nWhat the analyses found is compared too\.\nComponents of the fixture project: (\d+)\. The same: \1\. The same but for defaults the table of the engine explains: 0\. Changed only by the user of the outbound message: 0\. Changed only by entries the snapshot reads in part: 0\. Changed otherwise: 0\. Not in the org: 0\. Not read by the org: 0\.\nComponents only the org holds: 12, by type: CustomObject 2, FlowDefinition 10\.$/m,
    );
    // The org keeps a definition of each of the ten flows, which is a component of its own in the chunk.
    expect(output).toMatch(/^0 +105 +27 +\d+\.\d +1 +done$/m);
    expect(output).toMatch(
      /^Files by folder: applications 1, aura 7, classes 72, components 2, customMetadata 7, customPermissions 1, email 5, externalCredentials 1, flexipages 1, flowDefinitions 10, flows 10, globalValueSets 1, labels 1, layouts 1, lwc 6, mutingpermissionsets 1, namedCredentials 1, objects \d+, pages 4, permissionsetgroups 1, permissionsets 2, profiles 1, quickActions 1, reportTypes 4, tabs 1, triggers 6, workflows 2$/m,
    );
    // The mock org hands out of a standard object what the project holds of it, and the file of the object, as the
    // Salesforce library writes a retrieve: of Account its seven custom fields, one a lookup, and its validation rule.
    expect(output).toContain(
      [
        'What the snapshot holds of the standard objects Account, Contact and PersonAccount:',
        'OBJECT         FILE OF THE OBJECT  STANDARD FIELDS  CUSTOM FIELDS  FIELDS THAT NAME A RELATIONSHIP  OTHER FILES',
        'Account        yes                 0                7              1                                1',
        'Contact        no                  0                0              0                                0',
        'PersonAccount  no                  0                0              0                                0',
        'Files of standard fields of any object: 0. Of them, files that name a relationship (relationshipName): 0.',
        'The child relationship Contacts of the standard field Contact.AccountId, as the whole text of an element of a file of metadata: in 1 file, of which 1 of the fixture project. Files by the element: masterLabel 1, relationship 1.',
        // The class of the fixture project that queries the contacts of an account.
        'The word Contacts in another file: in 1 file, of which 1 of the fixture project. Files by the first folder: classes 1.',
        '',
      ].join('\n'),
    );
    // The cross-check: the rows of the mock org, held against the analysis by the engine. The rows of the flows,
    // 62 as on the test org before the draft, 2 of the flow that Phase 3 added and 3 of the flow of the gate, are
    // compared: the org names one version of each flow, the latest. The rows of classes, triggers, components and
    // pages are compared at the level of the class or the component (decision record 0100).
    const rows = dependencies.rows.length;
    const cross = output.split('\n');
    expect(cross.slice(cross.indexOf(CROSS_CHECK))).toEqual([
      CROSS_CHECK,
      `Rows: ${String(rows)}, read with ${String(OF_SNAPSHOT)} requests. No answer shows that a row is missing.`,
      'The org named the active and the latest version of 10 flows. Flows whose active version is not the latest: 0. Flows with no active version: 1 (Invoice_Purge_Void). Versions that are neither active nor the latest: 0.',
      'Rows that are not compared, from a component of a type that is not analysed: 0.',
      'Rows with an end that is no component the org listed: 0. Rows from a component the snapshot does not hold or that was not analysed: 0.',
      'Rows from a version of a flow that the snapshot does not hold, such as a draft, which are not compared: 0.',
      'Rows compared: 374, which are 374 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 0.',
      // The merge field and the column of the page, and the expression of the Aura component (decision record 0100).
      '- not read  ApexPage:invoicelist -> CustomField:invoice__c.amount__c',
      '- not read  ApexPage:invoicelist -> CustomObject:invoice__c',
      '- not read  AuraDefinitionBundle:invoicepanel -> CustomField:invoice__c.status__c',
      // The type of the rows of a query with an aggregate function, which three classes name (decision record 0110).
      // The step names the class and not the type.
      '- no metadata  ApexClass:invoicelinetally -> a type of Apex that holds no metadata',
      '- no metadata  ApexClass:invoicetriggerhandler -> a type of Apex that holds no metadata',
      '- no metadata  ApexClass:parsertorture -> a type of Apex that holds no metadata',
      // The status of the line, which the aggregate query does not read, and whose name it reads through the lookup of
      // the line (decision record 0172).
      '- of an aggregate query  ApexClass:invoicelinetally -> CustomField:invoice_line__c.status__c',
      // Two pairs of Apex that the test org did not report in run 31 (`org-cross-check.test.ts`), and the write by DML
      // of the class of the gate on records that only a text names, which the mock org does not report either, as the
      // test org did not in run 48 (decision record 0157). The mock org reports nothing of the application, and whether
      // the test org reports the page it assigns was not measured (decision record 0160).
      'References of the analysis of a kind Salesforce reports, for which it has no row: 4.',
      '- only OrgLens  ApexClass:dynamicaccess -> CustomField:invoice__c.amount__c',
      '- only OrgLens  ApexClass:invoiceresaver -> CustomObject:invoice__c',
      '- only OrgLens  ApexClass:parsertorture -> CustomObject:invoice_line__c',
      '- only OrgLens  CustomApplication:billing -> FlexiPage:invoice_record_page',
      'References of the analysis of kinds the API does not report: 279 (standard-field (88), permission (41), name-in-text (36), custom-metadata (23), workflow-rule (18), standard-object (13), report-type (9), workflow-action (7), quick-action (6), roll-up-summary (5), field-attribute (4), field-update (4), record-type (4), global-variable (3), other (3), controlling-field (2), credential (2), lookup (2), lookup-filter (2), value-set (2), action-override (1), application-tab (1), inherited (1), override (1), subflow (1)).',
      // The same reading once more, without the query for the versions of the flows. No answer of the mock org says
      // that it holds more rows than it gives.
      `Read once more as the snapshot does it: ${String(OF_ROWS)} requests, ${String(rows)} rows. Answers in one page: ${String(OF_ROWS)}. Of them, 0 answers said that they hold more rows than they gave (totalSize).`,
      expect.stringMatching(
        new RegExp(
          `^Read once more with every answer cut off at 30 rows: \\d+ requests, ${String(rows)} rows, and the engine calls the reading whole\\. Queries counted as cut off: 0\\. Of them, still at that number of rows with no smaller part to ask for: 0, and with an answer that lacks a row another query gave: 0\\. Queries that failed: 0\\. Queries asked again per component, for more components than one query names: 0\\. As the org gave them, before one was cut off: Answers in one page: \\d+\\. Of them, 0 answers said that they hold more rows than they gave \\(totalSize\\)\\.$`,
        ),
      ) as string,
      'The parts give the same rows as the reading just before.',
    ]);
    // Before the cross-check, the descriptions of the objects. The mock org gives for the eight objects of the
    // fixture project what the step holds them against, so nothing differs.
    const descriptionsAt = cross.indexOf(DESCRIPTIONS_HEADING);
    expect(cross.slice(descriptionsAt, descriptionsAt + 9)).toEqual([
      DESCRIPTIONS_HEADING,
      expect.stringMatching(
        /^Objects asked for: 8, with 8 requests, in \d+\.\d s\. Described: 8\. Not known to the org: 0\. No description for another reason: 0\.$/,
      ) as string,
      // A user has no owner and no `IsDeleted`, a relationship of a custom metadata type is a text, and the owner of a
      // custom object can be a group (run 32 of "Live org").
      'Fields in the descriptions: 135. Lookups: 27, of which to more than one object: 3. Child relationships with a name: 8.',
      'Objects of the fixture project: 8. Described: 8.',
      'Fields of the fixture project with a file, of the objects that are described: 62. In the descriptions: 62.',
      'Fields the mock org of the tests writes for the purpose (those of every object of its kind, and standard fields of Account and User): 73. In the descriptions: 73.',
      'Fields whose type, objects or relationship differ from what the mock org writes: 0.',
      'Child relationships the mock org writes: 8. In the descriptions as written: 8.',
      '',
    ]);
    // The snapshot asked what the number above says, and the reading after it the same without the versions.
    const second = dependencies.queries.flatMap((soql, at) => (everyRow(soql) ? [at] : []))[1];
    expect(second).toBe(OF_SNAPSHOT);
    // The rows of a component the org did not list were asked for, where one query names every component.
    expect(dependencies.queries.some((soql) => soql.includes('MetadataComponentId NOT IN ('))).toBe(true);
    // The second reading asked per type, per pair of types and per component, and for nothing but the one object.
    expect(
      dependencies.queries.some((soql) =>
        soql.includes(
          "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField' AND MetadataComponentId IN (",
        ),
      ),
    ).toBe(true);
    // Besides, the snapshot asked once for the versions of the flows, and once for every version, and the second
    // reading did not.
    expect(dependencies.queries.filter((soql) => !soql.includes(' FROM MetadataComponentDependency'))).toEqual([
      'SELECT Id, DeveloperName, NamespacePrefix, ActiveVersionId, LatestVersionId FROM FlowDefinition',
      'SELECT Id, DefinitionId FROM Flow',
    ]);
    expectNoSecret(output);
  });

  it('says which pairs of the entries of Phase 2 Salesforce reports, by the ids the org listed', async () => {
    const flow = ['Flow', 'Invoice_After_Save'] as const;
    dependencies.rows.push(
      // In the answer key, and not reported by the test org: the flow that the flow calls, and an action the rule
      // starts. The mock org reports the other pairs of the flow as the test org does.
      dependencyRow(metadata, flow, ['Flow', 'Invoice_Recalculate']),
      dependencyRow(
        metadata,
        ['WorkflowRule', 'Invoice__c.Remind_When_Sent'],
        ['WorkflowFieldUpdate', 'Invoice__c.Set_Sub_Status_Reminder'],
      ),
      // A row from the same flow with an id the org did not list, and that it named for no version of a flow, to a
      // standard object, which the test org does not report from the flow.
      {
        ...dependencyRow(metadata, flow, ['CustomObject', 'Account']),
        MetadataComponentId: '301xx0000000077AAA',
      },
    );
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    const lines = output.split('\n');
    const ids = lines.indexOf('The rows of the Dependency API, by what the id of each end is the id of');
    const head = lines.indexOf(
      'The entries of Phase 2 of the answer key of the fixture project in the rows of the Dependency API',
    );
    const next = lines.indexOf(
      'The entries of Phase 3 of the answer key of the fixture project in the rows of the Dependency API',
    );
    const end = lines.indexOf(CROSS_CHECK);
    expect(ids).toBeGreaterThan(0);
    expect(head).toBeGreaterThan(ids);
    expect(next).toBeGreaterThan(head);
    expect(end).toBeGreaterThan(next);
    // What the id of a row is the id of. The rows are counted once, before the entries of each phase.
    const idSection = lines.slice(ids, head).join('\n');
    expect(idSection).toMatch(/^Flow +Flow +72$/m);
    expect(idSection).toMatch(/^Flow +not listed +1$/m);
    // The email templates: the three custom fields of the merge fields of the first, and, as the test org reports it
    // and the answer key does not hold it, the object whose fields they are, and of the second, which is of
    // Visualforce, the object of its record and the Visualforce component it holds (decision record 0163).
    expect(idSection).toMatch(/^EmailTemplate +EmailTemplate +6$/m);
    expect(idSection).toMatch(/^WorkflowRule +WorkflowRule +1$/m);
    // The rows of the mock org from the formulas of field updates, from the records of the custom metadata type and
    // from the field set, as the test org reports them.
    expect(idSection).toMatch(/^WorkflowFieldUpdate +WorkflowFieldUpdate +3$/m);
    expect(idSection).toMatch(/^\(the name of a custom metadata type\) +CustomMetadata +7$/m);
    expect(idSection).toMatch(/^FieldSet +FieldSet +4$/m);
    expect(idSection).toMatch(/^WorkflowAlert +WorkflowAlert +1$/m);
    const section = lines.slice(head, next).join('\n');
    // The pairs of the key for these entries, and how many of them the rows are.
    expect(section).toContain(
      'The answer key holds 226 pairs of a component and a component it refers to for these entries. The Dependency API reports 101 of them.',
    );
    // The two pairs of a flow and the class of its action have entries of Phase 3 as well: the method, and the
    // variable of the action that the flow sets.
    expect(section).toContain(
      'None of them is in key v1. 2 pairs have entries of another phase too, and are counted there as well.',
    );
    expect(section).toMatch(/^Flow +CustomField +64 +49$/m);
    expect(section).toMatch(/^EmailTemplate +CustomField +9 +3$/m);
    // What the API reports of the report types and a quick action was not measured, and the mock org reports nothing.
    expect(section).toMatch(/^ReportType +CustomField +22 +0$/m);
    expect(section).toMatch(/^QuickAction +CustomField +5 +0$/m);
    // Nor what it reports of an application, of which the mock org reports nothing (decision record 0160).
    expect(section).toMatch(/^CustomApplication +FlexiPage +1 +0$/m);
    expect(section).toMatch(/^Flow +Flow +1 +1$/m);
    expect(section).toMatch(/^WorkflowRule +WorkflowFieldUpdate +3 +1$/m);
    expect(section).toMatch(/^WorkflowFieldUpdate +CustomField +8 +3$/m);
    expect(section).toMatch(/^CustomMetadata +CustomObject +10 +7$/m);
    expect(section).toMatch(/^FieldSet +CustomField +5 +4$/m);
    expect(section).toMatch(/^record-of +7 +7$/m);
    // The fields the layout of an invoice shows, in its sections, its mini view and the columns of its related
    // lists, are 14 more. Of the pairs of a layout, the mock org reports the 9 that the test org reported in run 83:
    // the page and the custom fields, but not the columns of the related list (decision record 0228).
    expect(section).toMatch(/^listed-field +64 +11$/m);
    expect(section).toMatch(/^related-list +2 +2$/m);
    expect(section).toMatch(/^related-record +1 +1$/m);
    expect(section).toMatch(/^layout-item +1 +1$/m);
    expect(section).toMatch(/^Layout +CustomField +15 +8$/m);
    expect(section).toMatch(/^Layout +ApexPage +1 +1$/m);
    expect(section).toMatch(/^join +5 +0$/m);
    expect(section).toMatch(/^action +13 +8$/m);
    // By the type that refers and the kind of reference: the subflow and the actions of flows that start Apex, which
    // the test org reports, and the fields the rules read, which it does not.
    expect(section).toMatch(/^Flow +calls +3 +3$/m);
    expect(section).toMatch(/^Flow +reads +53 +38$/m);
    expect(section).toMatch(/^WorkflowRule +reads +12 +0$/m);
    expect(section).toMatch(/^CustomMetadata +references +30 +7$/m);
    expect(section).toContain('- reported  Flow:invoice_after_save -> CustomField:invoice__c.amount__c  (path; reads)');
    expect(section).toContain('- reported  Flow:invoice_after_save -> Flow:invoice_recalculate  (action; calls)');
    // The row with an id the org did not list is no row of the flow for the engine.
    expect(section).toContain('- missing   Flow:invoice_after_save -> CustomObject:account  (record; references)');
    expect(section).toContain(
      '- reported  WorkflowRule:invoice__c.remind_when_sent -> WorkflowFieldUpdate:invoice__c.set_sub_status_reminder  (action; references)',
    );
    expect(section).toContain(
      '- reported  CustomMetadata:billing_rule.default -> CustomObject:billing_rule__mdt  (record-of; references)',
    );
    expect(section).toContain(
      '- reported  FieldSet:invoice__c.invoice_summary -> CustomField:account.tier__c  (listed-field; reads)',
    );
    expect(section).toContain(
      '- missing   FieldSet:invoice__c.invoice_summary -> CustomField:invoice__c.name  (listed-field; reads)',
    );
    expect(section.split('\n').slice(-3)).toEqual([
      'Pairs the Dependency API reports from a component of the types CustomApplication, CustomMetadata, EmailTemplate, FieldSet, Flow, Layout, QuickAction, RecordType, ReportType, WorkflowAlert, WorkflowFieldUpdate, WorkflowOutboundMessage, WorkflowRule, WorkflowTask that the answer key does not hold: 1.',
      '- EmailTemplate:billing/invoice_overdue -> CustomObject:invoice__c',
      '',
    ]);
    // The cross-check compares the two rows from the flow and the rule, whose pairs the analysis has, and the rows of
    // the email template, which is analysed. It finds no component for the row with an id the org did not list.
    expect(output).toContain('Rows that are not compared, from a component of a type that is not analysed: 0.');
    expect(output).toContain(
      'Rows with an end that is no component the org listed: 1. Rows from a component the snapshot does not hold or that was not analysed: 0.',
    );
    expect(output).toContain(
      'Rows compared: 376, which are 376 pairs of components. The analysis has 362 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 0.',
    );
    expectNoSecret(output);
  });

  it('counts the rows from components of an analysed type that the org did not list, and names none', async () => {
    // Two email templates the org does not list, as an org does of a template of a folder its listing does not go
    // through. The log is public: it says the type and the numbers, and neither name (decision record 0226).
    dependencies.rows.push(
      dependencyRow(metadata, ['EmailTemplate', 'Slow_Note'], ['CustomField', 'Invoice__c.Amount__c']),
      dependencyRow(metadata, ['EmailTemplate', 'Wick_Note'], ['CustomField', 'Invoice__c.Amount__c']),
      dependencyRow(metadata, ['EmailTemplate', 'Wick_Note'], ['CustomField', 'Invoice__c.Status__c']),
    );
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain(
      'Rows with an end that is no component the org listed: 3. Rows from a component the snapshot does not hold or that was not analysed: 0.',
    );
    expect(output).toContain(
      'Of the rows with an end that is no component the org listed, 3 are from components of an analysed type that the org did not list (EmailTemplate (2)). Salesforce reports 3 pairs from them to a component the org listed. Types of which the reading does not show that it read every row of such components: 0.',
    );
    expect(output).not.toContain('Slow_Note');
    expect(output).not.toContain('Wick_Note');
    expectNoSecret(output);
  });

  it('says which pairs of the entries of Phase 3 Salesforce reports, by kind and by the type that refers', async () => {
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    const lines = output.split('\n');
    const head = lines.indexOf(
      'The entries of Phase 3 of the answer key of the fixture project in the rows of the Dependency API',
    );
    const end = lines.indexOf(CROSS_CHECK);
    expect(head).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(head);
    const section = lines.slice(head, end).join('\n');
    // The mock org reports the pairs that run 31 measured on the test org (`docs/research/phase-3/real-org.md`): of
    // Apex none to a standard field, none that only a text or a named credential names, and none of an inherited
    // method or of an override; of a component no field that only an attribute names; and nothing of a named
    // credential. The 14 pairs of the two classes of Phase 4 and the 2 of the trigger of the gate (decision record
    // 0155) follow the same rules, and so does the pair of the class of the gate that writes by DML the records that
    // only a text names, which the mock org does not report, as the test org did not in run 48 (decision record 0157).
    expect(section).toContain(
      'The answer key holds 279 pairs of a component and a component it refers to for these entries. The Dependency API reports 207 of them.',
    );
    // Key v2 holds the pairs of the Apex that was there before Phase 3, and the pair of a flow of Phase 2 and its
    // invocable action. The two pairs of a flow and a class have entries of Phase 2 as well.
    expect(section).toContain(
      'Of them, 182 pairs are not in key v2, and the Dependency API reports 131 of those. 2 pairs have entries of another phase too, and are counted there as well.',
    );
    expect(section).toMatch(/^ApexClass +ApexClass +25 +24 +24 +23$/m);
    expect(section).toMatch(/^ApexClass +CustomField +152 +100 +73 +42$/m);
    expect(section).toMatch(/^ApexClass +NamedCredential +1 +0 +1 +0$/m);
    expect(section).toMatch(/^ApexTrigger +ApexClass +2 +1 +2 +1$/m);
    expect(section).toMatch(/^ApexPage +ApexClass +3 +3 +3 +3$/m);
    expect(section).toMatch(/^AuraDefinitionBundle +ApexClass +1 +1 +1 +1$/m);
    expect(section).toMatch(/^LightningComponentBundle +CustomField +5 +3 +5 +3$/m);
    expect(section).toMatch(/^NamedCredential +ExternalCredential +1 +0 +1 +0$/m);
    // The entries of Phase 3 in a file of flows: the method of the invocable action, which is a pair of the flow
    // and the class that key v2 holds, and the generic action that the new flow hands its record to.
    expect(section).toMatch(/^Flow +ApexClass +2 +2 +1 +1$/m);
    expect(section).toContain(
      '- reported  Flow:invoice_object_name -> ApexClass:recordobjectaction  (action, parameter; calls, writes)',
    );
    expect(section).toContain(
      '- reported  Flow:invoice_review_screen -> ApexClass:invoicepaidaction  (action; calls; in key v2)',
    );
    // By the way the source names the target, and by the type that refers and the kind of reference.
    // The kinds are those of the table of run 31.
    expect(section).toMatch(/^call +16 +14 +16 +14$/m);
    expect(section).toMatch(/^import +7 +7 +7 +7$/m);
    expect(section).toMatch(/^tag +2 +2 +2 +2$/m);
    expect(section).toMatch(/^ApexClass +calls +16 +15 +16 +15$/m);
    expect(section).toMatch(/^ApexTrigger +calls +2 +1 +2 +1$/m);
    expect(section).toMatch(/^AuraDefinitionBundle +calls +1 +1 +1 +1$/m);
    expect(section).toMatch(/^LightningComponentBundle +calls +1 +1 +1 +1$/m);
    expect(section).toMatch(/^ApexPage +references +4 +4 +4 +4$/m);
    expect(section).toMatch(/^ApexClass +implements +2 +2 +2 +2$/m);
    expect(section).toMatch(/^ApexClass +uses-type +56 +55 +44 +43$/m);
    expect(section).toMatch(/^ApexClass +reads +168 +114 +92 +57$/m);
    expect(section).toContain(
      '- reported  LightningComponentBundle:invoicesummary -> ApexClass:invoicecontroller  (import; calls)',
    );
    expect(section).toContain(
      '- missing   ApexClass:invoicecalloutservice -> NamedCredential:billing_gateway  (credential; references)',
    );
    expect(section).toContain(
      '- missing   ApexClass:dynamicaccess -> CustomField:account.risk_score__c  (text; reads, writes; in key v2)',
    );
    // The six named pairs of run 31 that the key does not hold: the objects a path across relationships passes,
    // and the merge field and the expression of the negatives with `until: 3`, and the two of run 58 of the class whose
    // aggregate query reads the status of the invoice of a line: the invoice, and the status of the line (decision
    // record 0172). Then the three pairs to the type of the rows of a query with an aggregate function, which is named
    // by what it is (decision record 0110).
    expect(section.split('\n').slice(-13)).toEqual([
      'Pairs the Dependency API reports from a component of the types ApexClass, ApexPage, ApexTrigger, AuraDefinitionBundle, LightningComponentBundle, NamedCredential that the answer key does not hold: 11.',
      '- ApexClass:invoicebatch -> CustomObject:account',
      '- ApexClass:invoicebatch -> CustomObject:contact',
      '- ApexClass:invoicelineservice -> CustomObject:account',
      '- ApexClass:invoicelinetally -> CustomField:invoice_line__c.status__c',
      '- ApexClass:invoicelinetally -> CustomObject:invoice__c',
      '- ApexPage:invoicelist -> CustomField:invoice__c.amount__c',
      '- ApexPage:invoicelist -> CustomObject:invoice__c',
      '- AuraDefinitionBundle:invoicepanel -> CustomField:invoice__c.status__c',
      '- ApexClass:invoicelinetally -> a type of Apex that holds no metadata',
      '- ApexClass:invoicetriggerhandler -> a type of Apex that holds no metadata',
      '- ApexClass:parsertorture -> a type of Apex that holds no metadata',
      '',
    ]);
    expectNoSecret(output);
  });

  it('says which version of each flow the org handed out, and which one of the flow with a draft', async () => {
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    // The mock org hands out what the project holds: the version that is sent as active.
    expect(output).toContain(
      [
        'The flows of the fixture project, by the state the file names:',
        'FLOW                   STATE HERE  STATE FROM THE ORG',
        'Invoice_After_Save     Active      Active',
        'Invoice_Before_Save    Active      Active',
        'Invoice_Desk_Actions   Active      Active',
        'Invoice_Ledger_Notice  Active      Active',
        'Invoice_Line_Orphan    Active      Active',
        'Invoice_Object_Name    Active      Active',
        'Invoice_Purge_Void     Draft       Draft',
        'Invoice_Recalculate    Active      Active',
        'Invoice_Review_Screen  Active      Active',
        'Invoice_Sent_Process   Active      Active',
        'Invoice_Recalculate is the flow that the step "draft" sends once more as a draft, which differs in 3 places. The file from the org is the version that was sent as active.',
        '',
      ].join('\n'),
    );

    // The same lines for an org that hands out the draft, a file that is neither, and no file.
    const path = `flows/${FLOW_WITH_DRAFT}.flow-meta.xml`;
    const active = fixtureFiles().get(path)?.toString('utf8') ?? '';
    let draft = active;
    for (const [from, to] of DRAFT_CHANGES) draft = draft.replace(from, to);
    const last = (file: string | null): string | undefined =>
      flowLines(collected().log, (asked) => (asked === path ? file : null)).at(-1);
    expect(last(draft)).toBe(
      'Invoice_Recalculate is the flow that the step "draft" sends once more as a draft, which differs in 3 places. The file from the org is the draft.',
    );
    expect(last(draft.replace('<status>Draft</status>', '<status>Obsolete</status>'))).toBe(
      'Invoice_Recalculate is the flow that the step "draft" sends once more as a draft, which differs in 3 places. The file from the org has 2 of them as the draft has them and 0 as the version that was sent as active.',
    );
    const lines = flowLines(collected().log, (asked) =>
      asked === path ? draft.replace('<status>Draft</status>', '<status>Secret_Plan</status>') : null,
    );
    expect(lines).toContain('Invoice_Recalculate    Active      no state');
    expect(lines).toContain('Invoice_After_Save     Active      no file');
    expect(last(null)).toBe('Invoice_Sent_Process   Active      no file');
  });

  it('counts the versions of flows that are neither active nor the latest, and names only flows of the project', () => {
    const lines = flowVersionLines(collected().log, [
      {
        flow: FLOW_WITH_DRAFT,
        active: '301xx0000000001AAA',
        latest: '301xx0000000001AAA',
        others: ['301xx0000000002AAA', '301xx0000000003AAA'],
      },
      { flow: 'Not_Ours', active: '301xx0000000004AAA', latest: '301xx0000000005AAA', others: ['301xx0000000006AAA'] },
      { flow: 'Invoice_After_Save', active: '301xx0000000007AAA', latest: '301xx0000000007AAA', others: [] },
    ]);
    expect(lines).toEqual([
      'The org named the active and the latest version of 3 flows. Flows whose active version is not the latest: 1 (1 flow not of the fixture project). Flows with no active version: 0. Versions that are neither active nor the latest: 3, of 2 flows (Invoice_Recalculate, 1 flow not of the fixture project).',
    ]);
    expect(lines.join('\n')).not.toContain('301xx');
  });

  it('says that the snapshot holds the active version, where the org hands out the draft for the name of the flow', async () => {
    // The org of run 21: version 1 is active and version 2 is the draft, which the org hands out for the name.
    const dir = dirs.next();
    cpSync(FIXTURE, join(dir, 'force-app'), { recursive: true });
    const path = `flows/${FLOW_WITH_DRAFT}.flow-meta.xml`;
    const active = fixtureFiles().get(path)?.toString('utf8') ?? '';
    const draft = DRAFT_CHANGES.reduce((text, [from, to]) => text.replace(from, to), active);
    writeFileSync(join(dir, 'force-app/main/default', path), draft);
    const withDraft = await metadataFromSource(join(dir, 'force-app'));
    withDraft.flowVersions.set(FLOW_WITH_DRAFT, { latest: 2, older: new Map([[1, active]]) });
    mock.metadata = withDraft;
    // The Dependency API holds the rows of both versions: those of the draft carry the id the org lists the flow
    // with, and one of them is to the field only the draft reads. Those of the active version carry its own id.
    const rows = fixtureDependencyRows(withDraft);
    const ofFlow = rows.filter(
      (row) => row['MetadataComponentType'] === 'Flow' && row['MetadataComponentName'] === FLOW_WITH_DRAFT,
    );
    const activeId = withDraft.versionIdOf(FLOW_WITH_DRAFT, 1) ?? '';
    mock.dependencies = mockDependencies([
      ...rows,
      dependencyRow(withDraft, ['Flow', FLOW_WITH_DRAFT], ['CustomField', DRAFT_ONLY_FIELD]),
      ...ofFlow.map((row) => ({ ...row, MetadataComponentId: activeId })),
    ]);
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(ofFlow.length).toBeGreaterThan(5);
    // The rows of the active version are compared, as those of the one version were above, and those of the draft
    // are counted. With the ids of the versions, the reading in parts asks for the rows of each version by its id.
    expect(output).toContain(
      'The org named the active and the latest version of 10 flows. Flows whose active version is not the latest: 1 (Invoice_Recalculate). Flows with no active version: 1 (Invoice_Purge_Void). Versions that are neither active nor the latest: 0.',
    );
    expect(output).toContain(
      `Rows from a version of a flow that the snapshot does not hold, such as a draft, which are not compared: ${String(ofFlow.length + 1)}.`,
    );
    expect(output).toContain(
      'Rows compared: 374, which are 374 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 0.',
    );
    expect(output).toMatch(
      /^Read once more with every answer cut off at 30 rows: .+ the engine calls the reading whole\. /m,
    );
    expect(output).toContain('The parts give the same rows as the reading just before.');
    expect(output).toContain('Invoice_Recalculate    Active      Active\n');
    expect(output).toContain(
      'Invoice_Recalculate is the flow that the step "draft" sends once more as a draft, which differs in 3 places. The file from the org is the version that was sent as active.',
    );
    expect(output).toContain('- info FLOW_NEWER_VERSION: 1 observation\n');
    expect(output).toMatch(
      /After \d+\.\d s: 1 flow has a latest version that is not active\. The active version of each is asked for by its number\./,
    );
    expectNoSecret(output);
  });

  it('says when the org does not name the versions of its flows, and compares the rows by the ids it listed', async () => {
    dependencies.refuse = (soql) => (soql.includes(' FROM FlowDefinition') ? 'INVALID_TYPE' : undefined);
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain('- warning FLOW_VERSIONS_NOT_READ: 1 observation');
    const lines = output.split('\n');
    const at = lines.indexOf(CROSS_CHECK);
    // The org named no flow, so it was not asked for every version either.
    expect(lines.slice(at + 1, at + 3)).toEqual([
      `Rows: ${String(dependencies.rows.length)}, read with ${String(OF_ROWS + 1)} requests. No answer shows that a row is missing.`,
      'The snapshot holds no version of a flow. A row from a flow is matched by the id the org listed the flow with.',
    ]);
    // The org lists each flow with the id of its one version, so the rows are compared as where it names them.
    expect(output).toContain(
      'Rows compared: 374, which are 374 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 0.',
    );
    expectNoSecret(output);
  });

  it('fails when the analysis missed a reference that Salesforce reports, and names the pair', async () => {
    // The formula of this rule does not name the field. For this test, Salesforce says that it does.
    dependencies.rows.push(
      dependencyRow(
        metadata,
        ['ValidationRule', 'Invoice__c.Tax_Rate_Matches_Code'],
        ['CustomField', 'Invoice__c.Amount__c'],
      ),
    );
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output).toContain(
      'Rows compared: 375, which are 375 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 1.',
    );
    expect(output).toContain(
      '- missed  ValidationRule:invoice__c.tax_rate_matches_code -> CustomField:invoice__c.amount__c',
    );
    // The analysis of the snapshot has the error, so the snapshot has one observation.
    expect(output).toContain('- error REFERENCE_MISSED: 1 observation');
    expect(output.split('\n').slice(-2)).toEqual([
      '',
      '::error::The analysis missed a reference that Salesforce reports. The lines above name it where it is of the fixture project.',
    ]);
    expectNoSecret(output);
  });

  it('counts apart a pair from a flow to the object of a lookup field it names, and names the pair', async () => {
    // The flow of the gate names the lookup field of the line to its invoice, and no field of the invoice. Whether the
    // test org reports the pair is not measured: here the mock org does (decision record 0159).
    dependencies.rows.push(dependencyRow(metadata, ['Flow', 'Invoice_Line_Orphan'], ['CustomObject', 'Invoice__c']));
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain(
      'Rows compared: 375, which are 375 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 1 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 0.',
    );
    expect(output).toContain('- through a lookup  Flow:invoice_line_orphan -> CustomObject:invoice__c\n');
    expect(output).not.toContain('REFERENCE_MISSED');
    expectNoSecret(output);
  });

  it('does not read a field of an email template that holds a Visualforce component, and names the pair', async () => {
    // The template of the gate holds the component of the project, whose expressions are not read: a field Salesforce
    // reports for the template can be one they name. Whether the test org reports one is not measured: here the mock
    // org does (decision record 0198).
    dependencies.rows.push(
      dependencyRow(
        metadata,
        ['EmailTemplate', 'Billing/Invoice_Lines_Summary'],
        ['CustomField', 'Invoice__c.Status__c'],
      ),
    );
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain(
      'Rows compared: 375, which are 375 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 4 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 3 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 0.',
    );
    expect(output).toContain(
      '- not read  EmailTemplate:billing/invoice_lines_summary -> CustomField:invoice__c.status__c\n',
    );
    expect(output).not.toContain('REFERENCE_MISSED');
    expectNoSecret(output);
  });

  it('fails when the org has no Dependency API, and says with its code that nothing was compared', async () => {
    mock.dependencies = null;
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output).toContain('The snapshot of the test org is complete.');
    expect(output).toContain('- warning CROSS_CHECK_NOT_READ: 1 observation');
    // The query for the versions of the flows was refused as well, and counts with the others.
    expect(output.split('\n').slice(-4)).toEqual([
      CROSS_CHECK,
      'The Dependency API gave no answer (INVALID_TYPE), after 4 requests. Nothing was compared.',
      '',
      '::error::The analysis of the snapshot was not held against the Dependency API. The lines above say why.',
    ]);
    expectNoSecret(output);
  });

  it('says that rows are missing when the org refuses to be asked per component, and does not fail for it', async () => {
    // The org answers the queries of the snapshot. It refuses the query the reading in parts needs near the limit.
    dependencies.refuse = (soql) => (soql.includes('MetadataComponentId IN (') ? 'MALFORMED_QUERY' : undefined);
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toMatch(
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading partial\. Queries counted as cut off: \d+\. Of them, still at that number of rows with no smaller part to ask for: \d+, and with an answer that lacks a row another query gave: 0\. Queries that failed: [1-9]\d* \(MALFORMED_QUERY\)\. Queries asked again per component, for more components than one query names: 0\. As the org gave them, before one was cut off: Answers in one page: \d+\. Of them, 0 answers said that they hold more rows than they gave \(totalSize\)\.$/m,
    );
    // The step says which requests failed: the types, and how many ids, never an id. Every line between the
    // line of the reading and the line about the parts is one of them.
    const lines = output.split('\n');
    const head = lines.findIndex((line) => line.startsWith('Requests of this reading that failed: '));
    const end = lines.findIndex((line) => line.startsWith('The parts lack '));
    expect(lines[head - 1]).toMatch(/^Read once more with every answer cut off at 30 rows: /);
    const counts =
      /^Requests of this reading that failed: (\d+), for (\d+) different quer(?:y|ies)\. A request that was answered when it was sent again is among them\. By the condition of the query, with the number of ids in the place of the ids, and the code of the failure:$/.exec(
        lines[head] ?? '',
      );
    expect(counts).not.toBeNull();
    const listed = lines.slice(head + 1, end);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed).toEqual([...listed].sort());
    let queries = 0;
    let requests = 0;
    for (const line of listed) {
      const numbers =
        /^- MetadataComponentType = [A-Za-z]+ AND RefMetadataComponentType = [A-Za-z]+ AND MetadataComponentId IN \([1-9]\d* ids?\): MALFORMED_QUERY\. Queries: ([1-9]\d*)\. Requests: ([1-9]\d*)\.$/.exec(
          line,
        );
      expect(numbers, line).not.toBeNull();
      queries += Number(numbers?.[1]);
      requests += Number(numbers?.[2]);
    }
    // The numbers are those of the queries the mock org refused: a refusal is not asked again.
    const refused = dependencies.queries.filter((soql) => soql.includes('MetadataComponentId IN ('));
    expect(new Set(refused).size).toBe(refused.length);
    expect([Number(counts?.[1]), Number(counts?.[2])]).toEqual([refused.length, refused.length]);
    expect([requests, queries]).toEqual([refused.length, refused.length]);
    expect(output).toMatch(
      /^The parts lack [1-9]\d* rows? of the reading just before, and give 0 rows it does not have\.$/m,
    );
    expect(output).toMatch(
      /^The rows the parts lack, by the types of their two ends: (?:[A-Za-z]+ to [A-Za-z]+ [1-9]\d*(?:, )?)+\.$/m,
    );
    expect(output.split('\n').at(-1)).toBe(
      '::warning::The org refused a query the engine asks when a query is near the limit of rows.',
    );
    expectNoSecret(output);
  });

  it('fails when the parts give a row that the reading just before did not give', async () => {
    // The org gets a row between the reading as the snapshot does it and the queries for the parts: with the first
    // query for a part of a type, which on this small org only the reading in parts asks. For the step that is the
    // same as an engine whose parts give something else than the reading just before.
    const later = dependencyRow(metadata, ['ApexClass', 'InvoiceSelector'], ['CustomField', 'Invoice__c.Region__c']);
    const answer = dependencies.answer.bind(dependencies);
    dependencies.answer = (soql) => {
      if (ofPart(soql) && !dependencies.rows.includes(later)) dependencies.rows.push(later);
      return answer(soql);
    };
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output.split('\n').slice(-4)).toEqual([
      'The parts lack 0 rows of the reading just before, and give 1 row it does not have.',
      'The rows only the parts give, by the types of their two ends: ApexClass to CustomField 1.',
      '',
      '::error::Reading the Dependency API in parts gave other rows than the reading just before. The lines above say how many. If the org was changed in that moment, a second run tells.',
    ]);
    expectNoSecret(output);
  });

  it('fails when an answer of the Dependency API lacks a row that another answer gives', async () => {
    // The org gives a row with the query for every row and leaves it out of the query for its type, as an org does
    // that cuts an answer off below the limit. The reading of the snapshot sees that itself and is not whole. On
    // the test org, which holds few rows, that is no warning: before the rows were always asked for per type, the
    // step saw the same when it read them again in parts, and failed.
    const leavesOut = (asked: number): void => {
      const answer = dependencies.answer.bind(dependencies);
      let times = 0;
      dependencies.answer = (soql, metadata) => {
        const answered = answer(soql, metadata);
        if (!soql.endsWith(" WHERE MetadataComponentType = 'ApexClass'")) return answered;
        times += 1;
        if (times !== asked) return answered;
        const body = JSON.parse(answered.body) as { records: unknown[] };
        const records = body.records.slice(1);
        return {
          status: 200,
          body: JSON.stringify({ ...body, records, size: records.length, totalSize: records.length }),
        };
      };
    };
    const rows = dependencies.rows.length;
    const again = `Read once more as the snapshot does it: ${String(OF_ROWS)} requests, ${String(rows)} rows. Answers in one page: ${String(OF_ROWS)}. Of them, 0 answers said that they hold more rows than they gave (totalSize).`;
    leavesOut(1);
    const first = collected();
    await readOrg(first.log, { env: environment() });
    expect(first.log.failed).toBe(true);
    const lines = first.text().split('\n');
    // The row came with the first answer, so the snapshot holds it, and the comparison is the same.
    expect(lines[lines.indexOf(CROSS_CHECK) + 1]).toBe(
      `Rows: ${String(rows)}, read with ${String(OF_SNAPSHOT)} requests. Rows are missing, or may be: 1 query was cut off, 0 failed, and 0 asked again per component for more components than one query names.`,
    );
    // The rows are read again all the same, twice, and those readings find nothing: the org answers them in full.
    // What the snapshot kept is enough to fail the step, and it says that a snapshot does not keep why.
    const warning = lines.indexOf(
      '::warning::Rows of the Dependency API are missing, or may be. A reference the analysis missed can go unseen.',
    );
    expect(lines.slice(warning + 1, warning + 3)).toEqual([
      'The reading of the snapshot is not whole. The rows are read again all the same.',
      again,
    ]);
    expect(lines[warning + 3]).toMatch(
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading whole\. Queries counted as cut off: 0\. /,
    );
    expect(lines.slice(warning + 4)).toEqual([
      'The parts give the same rows as the reading just before.',
      '',
      '::error::The snapshot counted 1 query of the Dependency API as cut off, though no query failed and it holds fewer rows than half of what one answer gives at most. Only an answer that lacks a row another query gave, or one that says that it holds more rows than it gave, is known to cause that, and a snapshot does not keep which. If the org was changed in that moment, a second run tells.',
    ]);
    expect(dependencies.queries.filter(everyRow)).toHaveLength(3);
    expectNoSecret(first.text());

    // The same where the snapshot read every row, and the reading just after it lacks one. That reading says how
    // many queries it counts because another query gave a row that their answer lacks.
    dependencies.queries.length = 0;
    leavesOut(2);
    const second = collected();
    await readOrg(second.log, { env: environment() });
    expect(second.log.failed).toBe(true);
    expect(second.text().split('\n').slice(-4)).toEqual([
      again,
      'Answers of the Dependency API do not agree: the reading as the snapshot does it counted 1 query whose answer lacks a row that another query gave. If the org was changed in that moment, a second run tells.',
      '',
      '::error::The answers of the Dependency API did not agree with each other when it was read again. The lines above say how many queries are counted for it.',
    ]);
    // The parts were not asked for.
    expect(dependencies.queries.filter(everyRow)).toHaveLength(2);
    expect(dependencies.queries.filter(ofPart)).toEqual([]);
    expectNoSecret(second.text());

    // The same for the reading in parts: its first answer, cut off at 30 rows, gives a row that no other query of
    // that reading gives. The engine keeps the row and counts the query whose answer had to hold it.
    dependencies.queries.length = 0;
    const third = collected();
    losesARow();
    await readOrg(third.log, { env: environment() });
    expect(third.log.failed).toBe(true);
    const last = third.text().split('\n').slice(-5);
    expect(last[0]).toMatch(
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading partial\. Queries counted as cut off: 1\. Of them, still at that number of rows with no smaller part to ask for: 0, and with an answer that lacks a row another query gave: 1\. Queries that failed: 0\. /,
    );
    expect(last.slice(1)).toEqual([
      'The parts give the same rows as the reading just before.',
      'Answers of the Dependency API do not agree: the reading in parts counted 1 query whose answer lacks a row that another query gave. If the org was changed in that moment, a second run tells.',
      '',
      '::error::The answers of the Dependency API did not agree with each other when it was read again. The lines above say how many queries are counted for it.',
    ]);
    expectNoSecret(third.text());
  });

  it('fails for answers that do not agree also where one component alone is near the limit of the parts', async () => {
    // The class with the fewest rows gets 15 rows to fields and 15 to classes: 30 rows in all or more, and fewer
    // than 30 to any one type of target, so no query for it alone is near the limit of the parts.
    const perClass = new Map<string, number>();
    for (const row of dependencies.rows) {
      if (row['MetadataComponentType'] !== 'ApexClass') continue;
      const name = row['MetadataComponentName'] ?? '';
      perClass.set(name, (perClass.get(name) ?? 0) + 1);
    }
    const name = [...perClass].sort((a, b) => a[1] - b[1])[0]?.[0] ?? '';
    for (let at = 0; at < 15; at += 1) {
      dependencies.rows.push(
        dependencyRow(metadata, ['ApexClass', name], ['CustomField', `Invoice__c.Made_Up_${String(at)}__c`]),
        dependencyRow(metadata, ['ApexClass', name], ['ApexClass', `MadeUp${String(at)}`]),
      );
    }
    // With answers that agree, the reading in parts counts nothing, and the step does not fail.
    const healthy = collected();
    await readOrg(healthy.log, { env: environment() });
    expect(healthy.log.failed).toBe(false);
    expect(healthy.text()).toMatch(
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading whole\. Queries counted as cut off: 0\. /m,
    );

    // With the first answer of the reading in parts giving a row that no other query of that reading gives, it
    // fails as it does on the fixture project as it is.
    dependencies.queries.length = 0;
    losesARow();
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    expect(log.failed).toBe(true);
    expect(text().split('\n').slice(-3)).toEqual([
      'Answers of the Dependency API do not agree: the reading in parts counted 1 query whose answer lacks a row that another query gave. If the org was changed in that moment, a second run tells.',
      '',
      '::error::The answers of the Dependency API did not agree with each other when it was read again. The lines above say how many queries are counted for it.',
    ]);
    expectNoSecret(text());
  });

  it('does not fail where the reading in parts counts a query for a row of a version of a flow the org did not list', async () => {
    // The state of three runs on the test org: a flow has an active version and a draft, and the org does not
    // name the versions of its flows. The rows of the active version carry an id the org did not list. So the
    // reading in parts cannot ask for the rows of the flows per component, and counts that part: no answer
    // disagrees with another.
    const dir = dirs.next();
    cpSync(FIXTURE, join(dir, 'force-app'), { recursive: true });
    const path = `flows/${FLOW_WITH_DRAFT}.flow-meta.xml`;
    const active = fixtureFiles().get(path)?.toString('utf8') ?? '';
    const draft = DRAFT_CHANGES.reduce((text, [from, to]) => text.replace(from, to), active);
    writeFileSync(join(dir, 'force-app/main/default', path), draft);
    const withDraft = await metadataFromSource(join(dir, 'force-app'));
    withDraft.flowVersions.set(FLOW_WITH_DRAFT, { latest: 2, older: new Map([[1, active]]) });
    mock.metadata = withDraft;
    const rows = fixtureDependencyRows(withDraft);
    const ofFlow = rows.filter(
      (row) => row['MetadataComponentType'] === 'Flow' && row['MetadataComponentName'] === FLOW_WITH_DRAFT,
    );
    const activeId = withDraft.versionIdOf(FLOW_WITH_DRAFT, 1) ?? '';
    const org = mockDependencies([
      // The rows of the active version first: the org gives its rows in no order that is known.
      ...ofFlow.map((row) => ({ ...row, MetadataComponentId: activeId })),
      ...rows,
      dependencyRow(withDraft, ['Flow', FLOW_WITH_DRAFT], ['CustomField', DRAFT_ONLY_FIELD]),
    ]);
    org.refuse = (soql) => (soql.includes(' FROM FlowDefinition') ? 'INVALID_TYPE' : undefined);
    mock.dependencies = org;
    const counted =
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading partial\. Queries counted as cut off: 1\. Of them, still at that number of rows with no smaller part to ask for: 1, and with an answer that lacks a row another query gave: 0\. Queries that failed: 0\. /m;
    const unnamed = collected();
    await readOrg(unnamed.log, { env: environment() });
    expect(unnamed.text()).toContain('The snapshot holds no version of a flow.');
    expect(unnamed.text()).toMatch(counted);
    expect(unnamed.text()).toMatch(
      /^The parts lack \d+ rows of the reading just before, and give 0 rows it does not have\.$/m,
    );
    expect(unnamed.text()).not.toContain('do not agree');
    expect(unnamed.text()).not.toContain('::error::');
    expect(unnamed.log.failed).toBe(false);
    expectNoSecret(unnamed.text());

    // The same where the org names the versions, and the API holds rows of a version that is neither the active
    // nor the latest one.
    mock.metadata = metadata;
    const obsolete = dependencies.rows
      .filter((row) => row['MetadataComponentType'] === 'Flow' && row['MetadataComponentName'] === FLOW_WITH_DRAFT)
      .map((row) => ({ ...row, MetadataComponentId: '301xx0000000099AAA' }));
    dependencies.rows.unshift(...obsolete);
    mock.dependencies = dependencies;
    const older = collected();
    await readOrg(older.log, { env: environment() });
    expect(older.text()).toMatch(counted);
    expect(older.text()).not.toContain('do not agree');
    expect(older.text()).not.toContain('::error::');
    expect(older.log.failed).toBe(false);
    expectNoSecret(older.text());
  });

  it('reads in parts with the ids of every version the org names, and says when the org does not name them', async () => {
    // The state of run 29 on the test org: a deploy made a new version of a flow and left the old one, with its
    // rows. The org names the old one (decision record 0078), so the reading in parts asks for its rows by its id,
    // as the snapshot does, and is whole.
    const kept = await metadataFromSource(FIXTURE);
    const path = `flows/${FLOW_WITH_DRAFT}.flow-meta.xml`;
    const file = fixtureFiles().get(path)?.toString('utf8') ?? '';
    kept.flowVersions.set(FLOW_WITH_DRAFT, {
      latest: 2,
      older: new Map([[1, file.replace('<status>Active</status>', '<status>Obsolete</status>')]]),
    });
    mock.metadata = kept;
    const oldId = kept.versionIdOf(FLOW_WITH_DRAFT, 1) ?? '';
    const rows = fixtureDependencyRows(kept);
    const ofOld = rows
      .filter((row) => row['MetadataComponentType'] === 'Flow' && row['MetadataComponentName'] === FLOW_WITH_DRAFT)
      .map((row) => ({ ...row, MetadataComponentId: oldId }));
    expect(ofOld.length).toBeGreaterThan(5);
    // The rows of the old version first, so that an answer that is cut off holds them.
    const org = (): MockDependencies => mockDependencies([...ofOld, ...rows]);
    mock.dependencies = org();
    const named = collected();
    await readOrg(named.log, { env: environment() });
    const output = named.text();
    expect(named.log.failed).toBe(false);
    expect(output).toContain('Versions that are neither active nor the latest: 1, of 1 flow (Invoice_Recalculate).');
    expect(output).toContain(
      `Rows from a version of a flow that the snapshot does not hold, such as a draft, which are not compared: ${String(ofOld.length)}.`,
    );
    expect(output).toMatch(
      /^Read once more with every answer cut off at 30 rows: .+ the engine calls the reading whole\. /m,
    );
    expect(output).toContain('The parts give the same rows as the reading just before.');
    expect(output).not.toContain('FLOW_VERSIONS_NOT_READ');
    expect(output).not.toContain(oldId.slice(0, 15));
    expectNoSecret(output);

    // An org that refuses the query of every version: the warning says which query was not answered, with its
    // code, and the reading in parts counts the part that holds the rows of the old version, as in run 29.
    const refusing = org();
    refusing.refuse = (soql) => (soql.endsWith(' FROM Flow') ? 'INVALID_TYPE' : undefined);
    mock.dependencies = refusing;
    const unnamed = collected();
    await readOrg(unnamed.log, { env: environment() });
    const refused = unnamed.text();
    expect(refused).toContain(
      'The warning FLOW_VERSIONS_NOT_READ: the query of FlowDefinition was answered in whole, the query of Flow not answered (INVALID_TYPE). Flows the org listed and named no version of: 0.',
    );
    expect(refused).toContain('Versions that are neither active nor the latest: 0.');
    expect(refused).toMatch(
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading partial\. Queries counted as cut off: 1\. /m,
    );
    expect(unnamed.log.failed).toBe(false);
    expectNoSecret(refused);
  });

  it('says how the org answered each query behind the warning about the versions of flows', () => {
    const line = (details: Record<string, unknown>): string => flowVersionsNotReadLine(collected().log, details);
    expect(
      line({ state: 'partial', code: 'QUERY_TIMEOUT', notNamed: 2, versionsState: 'whole', versionsCode: null }),
    ).toBe(
      'The warning FLOW_VERSIONS_NOT_READ: the query of FlowDefinition was answered in part (QUERY_TIMEOUT), the query of Flow answered in whole. Flows the org listed and named no version of: 2.',
    );
    expect(line({ state: 'none', code: 'INVALID_TYPE', notNamed: 6, versionsState: 'none', versionsCode: null })).toBe(
      'The warning FLOW_VERSIONS_NOT_READ: the query of FlowDefinition was not answered (INVALID_TYPE), the query of Flow not asked. Flows the org listed and named no version of: 6.',
    );
    // What the log may not print is not printed.
    expect(
      line({ state: 'whole', code: null, versionsState: 'partial', versionsCode: 'The org said 00Dxx0000001gEREAY' }),
    ).toBe(
      'The warning FLOW_VERSIONS_NOT_READ: the query of FlowDefinition was answered in whole, the query of Flow answered in part (a code that is not shown). Flows the org listed and named no version of: unknown.',
    );
    expect(line({})).toContain('the query of FlowDefinition was of a state that is not known');
  });

  it('fails for answers that do not agree also where a query of the snapshot failed', async () => {
    // The first query of the snapshot takes the org too long, and the query of a type that only the rest shows
    // lacks a row the rest gave. The snapshot keeps the code of the failure and one query that was cut off, which
    // a failure can cause as well. The reading after the snapshot says that the query is counted because answers
    // do not agree.
    const answer = dependencies.answer.bind(dependencies);
    let first = true;
    dependencies.answer = (soql, meta) => {
      if (everyRow(soql) && first) {
        first = false;
        dependencies.queries.push(soql);
        return { status: 400, body: JSON.stringify([{ message: 'Too long.', errorCode: 'QUERY_TIMEOUT' }]) };
      }
      const answered = answer(soql, meta);
      if (!soql.endsWith(" WHERE MetadataComponentType = 'FieldSet'")) return answered;
      const body = JSON.parse(answered.body) as { records: unknown[] };
      const records = body.records.slice(1);
      return {
        status: 200,
        body: JSON.stringify({ ...body, records, size: records.length, totalSize: records.length }),
      };
    };
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(output).toContain(
      'Rows are missing, or may be: 1 query was cut off, 0 failed, and 0 asked again per component for more components than one query names. The code of the first failure: QUERY_TIMEOUT.',
    );
    expect(output.split('\n').slice(-5)).toEqual([
      'The reading of the snapshot is not whole. The rows are read again all the same.',
      `Read once more as the snapshot does it: ${String(OF_ROWS)} requests, ${String(dependencies.rows.length)} rows. Answers in one page: ${String(OF_ROWS)}. Of them, 0 answers said that they hold more rows than they gave (totalSize).`,
      'Answers of the Dependency API do not agree: the reading as the snapshot does it counted 1 query whose answer lacks a row that another query gave. If the org was changed in that moment, a second run tells.',
      '',
      '::error::The answers of the Dependency API did not agree with each other when it was read again. The lines above say how many queries are counted for it.',
    ]);
    expect(log.failed).toBe(true);
    expectNoSecret(output);
  });

  it('fails where the reading after the snapshot counts a query that neither its rows nor another answer explain', async () => {
    // The org says of every answer about the field sets that it holds as many rows as an answer at the limit, and
    // gives the few it has. So the engine asks for them in parts, down to a part it cannot ask for in a smaller
    // one, which it counts. The snapshot is not answered that way: only the reading after it is.
    const answer = dependencies.answer.bind(dependencies);
    dependencies.answer = (soql, meta) => {
      const answered = answer(soql, meta);
      if (dependencies.queries.filter(everyRow).length < 2) return answered;
      if (!soql.includes(" WHERE MetadataComponentType = 'FieldSet'") || answered.status !== 200) return answered;
      const body = JSON.parse(answered.body) as { records: unknown[] };
      return { status: 200, body: JSON.stringify({ ...body, totalSize: 2_000 }) };
    };
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const lines = text().split('\n');
    expect(lines.at(-4)).toMatch(
      /^Read once more as the snapshot does it: \d+ requests, \d+ rows\. Answers in one page: \d+\. Of them, [1-9]\d* answers? said that (?:it holds|they hold) more rows than (?:it|they) gave \(totalSize\)\.$/,
    );
    expect(lines.slice(-3)).toEqual([
      expect.stringMatching(
        /^The reading as the snapshot does it says that rows are missing, or may be: [1-9]\d* quer(?:y|ies) cut off, 0 failed\. No query failed, no answer lacks a row that another query gave, and the reading holds fewer rows than half of what one answer gives at most\. The line before says how many answers said that they hold more rows than they gave\.$/,
      ) as string,
      '',
      '::error::The Dependency API was read again as the snapshot does it, and a query is counted as cut off though the reading holds too few rows for an answer near the limit. The lines above say how many, and what the answers said that they hold.',
    ]);
    expect(log.failed).toBe(true);
    expectNoSecret(text());
  });

  it('asks per group of components as the snapshot does where an answer after the snapshot says that it is near the limit', async () => {
    // The org says of the answer about the classes, and of the answer about each part of them, that it holds as
    // many rows as an answer at the limit, and gives the rows it has. An answer for a group of components says
    // what it holds. The snapshot is not answered that way: only the readings after it are. The first of them is
    // given the ids of the classes the org listed, as the snapshot was. So it asks for those rows per group of
    // the classes, every row comes, and it counts nothing: without the ids it would count each part at once.
    const answer = dependencies.answer.bind(dependencies);
    dependencies.answer = (soql, meta) => {
      const answered = answer(soql, meta);
      if (dependencies.queries.filter(everyRow).length < 2) return answered;
      if (!soql.includes(" WHERE MetadataComponentType = 'ApexClass'") || answered.status !== 200) return answered;
      if (soql.includes(' AND MetadataComponentId ')) return answered;
      const body = JSON.parse(answered.body) as { records: unknown[] };
      return { status: 200, body: JSON.stringify({ ...body, totalSize: 2_000 }) };
    };
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    const rows = dependencies.rows.length;
    expect(output).toContain(
      `Rows: ${String(rows)}, read with ${String(OF_SNAPSHOT)} requests. No answer shows that a row is missing.`,
    );
    const lines = output.split('\n');
    expect(lines.at(-3)).toMatch(
      new RegExp(
        `^Read once more as the snapshot does it: \\d+ requests, ${String(rows)} rows\\. Answers in one page: \\d+\\. Of them, [1-9]\\d* answers said that they hold more rows than they gave \\(totalSize\\)\\.$`,
      ),
    );
    expect(lines.at(-2)).toMatch(
      /^Read once more with every answer cut off at 30 rows: \d+ requests, \d+ rows, and the engine calls the reading whole\. Queries counted as cut off: 0\. /,
    );
    expect(lines.at(-1)).toBe('The parts give the same rows as the reading just before.');
    expect(log.failed ? log.lines : []).toEqual([]);
    // The reading after the snapshot is the queries from the second one for every row up to the third.
    const starts = dependencies.queries.flatMap((soql, at) => (everyRow(soql) ? [at] : []));
    expect(starts).toHaveLength(3);
    expect(
      dependencies.queries
        .slice(starts[1], starts[2])
        .some((soql) =>
          soql.includes(
            "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField' AND MetadataComponentId IN (",
          ),
        ),
    ).toBe(true);
    expectNoSecret(output);
  });

  it('does not read in parts an org that holds fewer rows than the parts are cut off at', async () => {
    dependencies.rows.length = 20;
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output.split('\n').at(-1)).toBe('The org holds fewer than 30 rows, so reading them in parts was not tried.');
    // The snapshot and the reading as it does it asked for every row, and per type. No part of a type was asked.
    expect(dependencies.queries.filter(everyRow)).toHaveLength(2);
    expect(dependencies.queries.filter(ofPart)).toEqual([]);
    expectNoSecret(output);
  });

  it('fails when the snapshot is partial, and names the component of the fixture project that is missing', async () => {
    metadata.withheld.add('ApexClass:InvoiceSelector');
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output).toContain('The snapshot of the test org is partial.');
    expect(output).toMatch(/^ApexClass +36 +35 +ok$/m);
    expect(output).toContain(
      '- error NOT_RETRIEVED: 1 observation, about 1 components, files or remarks. Types: ApexClass',
    );
    expect(output).toContain("- 1 time: Entity of type 'ApexClass' named '(a name)' cannot be found");
    expect(output).toContain('- ApexClass InvoiceSelector: listed, not retrieved');
    expect(output).toContain('- classes/InvoiceSelector.cls: not in the snapshot');
    expect(output).toContain(
      '- ApexClass: 1 of 36 did not come back. State: unmanaged (1). Forms of the names: a (1).',
    );
    expect(output.split('\n').slice(-2)).toEqual([
      '',
      '::error::The fixture project is not whole in the snapshot of the test org. The lines above say what is missing.',
    ]);
    expectNoSecret(output);
  });

  it('says with codes that the org refused, and what the snapshot holds so far', async () => {
    metadata.failing.add('ApexTrigger');
    mock.intercept = (request) =>
      request.body.includes('<retrieve')
        ? {
            status: 500,
            type: 'text/xml',
            body: `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><soapenv:Fault><faultcode>sf:REQUEST_LIMIT_EXCEEDED</faultcode><faultstring>REQUEST_LIMIT_EXCEEDED: TotalRequests Limit exceeded for ${USERNAME}</faultstring></soapenv:Fault></soapenv:Body></soapenv:Envelope>`,
          }
        : undefined;
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output).toMatch(/Retrieves: 1 chunk, 0 stored, 0 failed, 1 not ended\./);
    expect(output).toMatch(/^ApexTrigger +0 +0 +failed$/m);
    expect(output).toContain('- and 160 more components.');
    expect(output).toContain('- and 202 more files that are not in the snapshot.');
    expect(output).toContain(
      '- error LISTING_FAILED: 1 observation. Types: ApexTrigger. Codes of Salesforce: INVALID_TYPE (1)',
    );
    expect(output.split('\n').slice(-5)).toEqual([
      '',
      '::error::The snapshot of the test org did not end: SOURCE_READ_FAILED (REQUEST_REFUSED).',
      'Code of Salesforce: REQUEST_LIMIT_EXCEEDED',
      'Unfinished snapshot: #1',
      'The message is not shown here. docs/cli.md lists the codes.',
    ]);
    expectNoSecret(output);
  });
});

describe('reading an org that holds more than the fixture project', () => {
  /** Names of components that are not of the fixture project. None may ever stand in the output. */
  const FOREIGN = [
    'SecretPlan',
    'SECRET_PLANS',
    'Secret_Plan',
    'Takeover',
    'hidden_notes',
    'HiddenNotes',
    'Globex',
    'Deals',
    'Budget',
  ];

  /**
   * A mock org that holds the fixture project and, beside it, a class, an object with a field, and a report in a
   * folder. `extra`: more files, by their paths below `main/default`.
   */
  async function withMore(extra: Readonly<Record<string, string>> = {}): Promise<MockMetadata> {
    const dir = dirs.next();
    cpSync(FIXTURE, join(dir, 'force-app'), { recursive: true });
    const base = join(dir, 'force-app/main/default');
    const xml = (type: string, inner: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">${inner}</${type}>\n`;
    const write = (path: string, content: string): void => {
      mkdirSync(join(base, path, '..'), { recursive: true });
      writeFileSync(join(base, path), content);
    };
    write('classes/SecretPlan.cls', 'public class SecretPlan {}\n');
    write('classes/SecretPlan.cls-meta.xml', xml('ApexClass', '<apiVersion>65.0</apiVersion><status>Active</status>'));
    write(
      'objects/Secret_Plan__c/Secret_Plan__c.object-meta.xml',
      xml(
        'CustomObject',
        '<deploymentStatus>Deployed</deploymentStatus><label>Secret Plan</label><nameField><label>Name</label><type>Text</type></nameField><pluralLabel>Secret Plans</pluralLabel><sharingModel>ReadWrite</sharingModel>',
      ),
    );
    write(
      'objects/Secret_Plan__c/fields/Takeover_Date__c.field-meta.xml',
      xml('CustomField', '<fullName>Takeover_Date__c</fullName><label>Takeover Date</label><type>Date</type>'),
    );
    write('reports/SECRET_PLANS.reportFolder-meta.xml', xml('ReportFolder', '<name>Secret plans</name>'));
    write('reports/SECRET_PLANS/Takeover.report-meta.xml', xml('Report', '<name>Takeover</name>'));
    for (const [path, content] of Object.entries(extra)) write(path, content);
    const more = await metadataFromSource(join(dir, 'force-app'));
    more.pollsBeforeDone = 0;
    mock.metadata = more;
    // The same rows, with the ids this org lists the components with.
    dependencies = mockDependencies(fixtureDependencyRows(more));
    mock.dependencies = dependencies;
    return more;
  }

  const expectNothingForeign = (output: string): void => {
    for (const name of FOREIGN) expect(output).not.toContain(name);
    expectNoSecret(output);
  };

  it('names no component of the org in a partial snapshot, whatever was observed', async () => {
    const more = await withMore();
    more.withheld.add('ApexClass:SecretPlan');
    more.unlistedParents.add('CustomObject:Secret_Plan__c');
    more.extraFiles.set('hidden_notes/Takeover.txt', 'not metadata');
    // Files whose folder and ending are made of letters alone, as a name of a type or of a code is.
    more.extraFiles.set('HiddenNotes/Budget.MergerWithGlobex', 'not metadata');
    more.extraFiles.set('documents/Deals/Plan.AcmeTakeover', 'not metadata');
    // The org refuses to list one folder.
    mock.intercept = (request) =>
      request.body.includes('<folder>SECRET_PLANS</folder>')
        ? soapFault('INSUFFICIENT_ACCESS', 'insufficient access rights on SECRET_PLANS')
        : undefined;
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    // The fixture project is whole in the snapshot. What the org holds beside it and does not hand out is a warning.
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output.split('\n').at(-1)).toBe(
      '::warning::The snapshot of the test org is not complete, and the fixture project is whole in it. The observations above say what is missing.',
    );
    expect(output).toContain('The snapshot of the test org is partial.');
    // What is missing is described without a name.
    expect(output).toContain(
      '- ApexClass: 1 of 37 did not come back. State: unmanaged (1). Forms of the names: a (1).',
    );
    expect(output).toContain('- CustomObject: 1. Forms of the names: a (1).');
    expect(output).toContain(
      '- 1 time: in (a folder that is not shown), 1 level deep, a name that ends in .txt. In everyday words: The file … to no metadata type that is known.',
    );
    // Each of these observations holds a name of the org in the database. The code is shown, the name is not.
    // A report is of no type of the logic tier, so its listing that failed is a warning.
    expect(output).toContain(
      '- warning LISTING_FAILED: 1 observation. Types: Report. Codes of Salesforce: INSUFFICIENT_ACCESS (1)',
    );
    expect(output).toContain(
      '- error NOT_RETRIEVED: 1 observation, about 1 components, files or remarks. Types: ApexClass',
    );
    expect(output).toContain(
      '- info UNLISTED_COMPONENTS: 1 observation, about 1 components, files or remarks. Types: CustomObject',
    );
    // The file beside the metadata, whose place the engine keeps in the observation. Two lie in a folder of no
    // type that is known, which counts against the logic tier. The third lies in the folder of the documents.
    expect(output).toContain('- error RESOLVE_FAILED: 2 observations');
    expect(output).toContain('- warning RESOLVE_FAILED: 1 observation. Types: Document, DocumentFolder');
    expect(output).toContain(
      '- 1 time: in (a folder that is not shown), 1 level deep, a name that ends in (an ending that is not shown). In everyday words:',
    );
    expect(output).toContain(
      '- 1 time: in documents, 2 levels deep, a name that ends in (an ending that is not shown). In everyday words:',
    );
    expect(output).toContain("- 1 time: Entity of type 'ApexClass' named '(a name)' cannot be found");
    expect(output).toMatch(/^ApexClass +37 +36 +ok$/m);
    expect(output).toMatch(/^Report +0 +0 +failed$/m);
    expect(output).toContain('Fixture project: 180 components. Listed by the org: 180. Retrieved: 180.');
    expectNothingForeign(output);
  });

  it('names no component of the org in what the cross-check found, and counts the pairs it does not name', async () => {
    const more = await withMore();
    const date: readonly [string, string] = ['CustomField', 'Secret_Plan__c.Takeover_Date__c'];
    dependencies.rows.push(
      // From a class of the org to a field of the org that the class does not name: a reference the analysis does
      // not have.
      dependencyRow(more, ['ApexClass', 'SecretPlan'], date),
      // From a Lightning page of the org, of a type whose rows are not compared. The type is shown.
      {
        ...dependencyRow(more, ['ApexClass', 'SecretPlan'], date),
        MetadataComponentType: 'FlexiPage',
        MetadataComponentName: 'Secret_Plan_Record_Page',
        MetadataComponentId: '0M0xx0000000099AAA',
      },
      // From a field of the org to a field of the fixture project: a reference the analysis does not have.
      dependencyRow(more, date, ['CustomField', 'Invoice__c.Amount__c']),
      // From a record of a custom metadata type of the org, whose type the API writes in the place of a type. The
      // org does not list the record, so the row is not matched.
      {
        ...dependencyRow(more, ['ApexClass', 'SecretPlan'], date),
        MetadataComponentType: 'Secret_Plan__mdt',
        MetadataComponentName: 'Takeover',
        MetadataComponentId: 'm00xx0000000099AAA',
      },
      // A type that is no name of a metadata type.
      {
        ...dependencyRow(more, ['ApexClass', 'SecretPlan'], date),
        MetadataComponentType: 'Hidden_Notes',
        MetadataComponentId: 'a0Zxx0000000099AAA',
      },
      // From a class of the org to the type of the rows of a query with an aggregate function, which holds no
      // metadata: no error, and counted without a name (decision record 0110).
      dependencyRow(more, ['ApexClass', 'SecretPlan'], ['CustomObject', 'AggregateResult']),
    );
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(output).toContain(
      'Rows that are not compared, from a component of a type that is not analysed: 2 ((a type that is not shown) (1), FlexiPage (1)).',
    );
    expect(output).toContain(
      'Rows with an end that is no component the org listed: 1. Rows from a component the snapshot does not hold or that was not analysed: 0.',
    );
    expect(output).toContain(
      'Rows compared: 377, which are 377 pairs of components. The analysis has 360 of them, has 7 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, has 0 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 0 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 4 to a type of Apex that holds no metadata, has 0 from a flow through a lookup field that leads to the object, has 0 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 0 from a flow to an object that a lookup of several objects can lead to, counts apart 0 from a knowledge article type to its record page, counts apart 0 to an object behind a relationship that it did not follow, and missed 2.',
    );
    // The pair to the type from the class of the org is counted, and neither end is named.
    expect(output).toContain(
      '- 1 pair to such a type is from a component that is not of the fixture project, and is not named.\n',
    );
    expect(output).toContain(
      '- 2 pairs have a component that is not of the fixture project, and are not named. By the types of their two ends: ApexClass to CustomField (1), CustomField to CustomField (1).',
    );
    expect(output).not.toContain('- missed');
    // The observations of the analysis name the components in the database. The code is shown, the names are not. The
    // pair from a class is an error as well (decision record 0101).
    expect(output).toContain('- error REFERENCE_MISSED: 2 observations\n');
    expect(output).not.toContain('- warning REFERENCE_MISSED');
    expect(log.failed).toBe(true);
    expect(output.split('\n').at(-1)).toBe(
      '::error::The analysis missed a reference that Salesforce reports. The lines above name it where it is of the fixture project.',
    );
    expectNothingForeign(output);
  });

  it('describes a pair the analysis missed from a class of the org by its form, and names nothing of it', async () => {
    const meta =
      '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata"><apiVersion>65.0</apiVersion><status>Active</status></ApexClass>\n';
    // A class of the org that names its object in a comment and in a text no query runs, and a standard object as
    // a type and before a dot, which the analysis knows as no object: Salesforce reports both, the analysis neither.
    // It reads a field of the fixture and a variable named like the standard object, which the analysis has.
    const more = await withMore({
      'classes/SecretPlanner.cls': [
        'public class SecretPlanner {',
        '    // Each Secret_Plan__c is planned here.',
        "    public static String kind = 'Secret_Plan__c';",
        '    public static List<Network> places;',
        '    public static Invoice__c last;',
        '    public static String network;',
        '    public static Id current() {',
        '        return Network.getNetworkId();',
        '    }',
        '    public static String where() { return network + last.Status__c; }',
        '}',
        '',
      ].join('\n'),
      'classes/SecretPlanner.cls-meta.xml': meta,
    });
    // Ten more standard objects the class does not name, so that more pairs are missed than are described.
    const others = ['Account', 'Asset', 'Campaign', 'Case', 'Contract', 'Idea', 'Lead', 'Order', 'Solution', 'Task'];
    dependencies.rows.push(
      dependencyRow(more, ['ApexClass', 'SecretPlanner'], ['CustomObject', 'Secret_Plan__c']),
      dependencyRow(more, ['ApexClass', 'SecretPlanner'], ['CustomObject', 'Network']),
      ...others.map((object) => dependencyRow(more, ['ApexClass', 'SecretPlanner'], ['CustomObject', object])),
    );
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    // Each of the ten pairs described says the same of the class, which reads a field and two variables.
    const theClass = 'ApexClass of the org itself, whose file has 11 lines, with 6 components below it';
    const issues = '     Issues of the analysis on it and the components below it: REFERENCE_MISSED (12).';
    const references =
      '     The analysis has 5 references from them (reads ApexClass (3), reads CustomField (1), uses-type CustomObject (1))';
    const nowhere =
      '     The name of the one referred to stands in that file 0 times as a word of its own, 0 of them in quotes and 0 in a comment. Of all of them, 0 stand before a dot and 0 after FROM.';
    expect(output).toContain(
      [
        '- 12 pairs have a component that is not of the fixture project, and are not named. By the types of their two ends: ApexClass to CustomObject (12).',
        `  1. ${theClass}, to CustomObject, no ending of a custom object, which the snapshot holds.`,
        issues,
        nowhere,
        `${references}, 0 of them to a name that ends as the name of the one referred to.`,
        `  2. ${theClass}, to CustomObject, no ending of a custom object, which the snapshot does not hold.`,
      ].join('\n'),
    );
    // The standard object, as a type, before a dot and as the name of a variable, which two references read.
    expect(output).toContain(
      [
        `  8. ${theClass}, to CustomObject, no ending of a custom object, which the snapshot does not hold.`,
        issues,
        '     The name of the one referred to stands in that file 4 times as a word of its own, 0 of them in quotes and 0 in a comment. Of all of them, 1 stand before a dot and 0 after FROM.',
        `${references}, 2 of them to a name that ends as the name of the one referred to (ApexClass resolved (2)).`,
      ].join('\n'),
    );
    // The custom object, in quotes and in a comment.
    expect(output).toContain(
      [
        `  10. ${theClass}, to CustomObject, ends in __c, which the snapshot holds.`,
        issues,
        '     The name of the one referred to stands in that file 2 times as a word of its own, 1 of them in quotes and 1 in a comment. Of all of them, 0 stand before a dot and 0 after FROM.',
        `${references}, 0 of them to a name that ends as the name of the one referred to.`,
        '  The other 2 pairs are not described.',
      ].join('\n'),
    );
    expect(log.failed).toBe(true);
    expectNothingForeign(output);
  });

  it('names no flow and no rule of the org among the pairs of the entries of Phase 2', () => {
    // The mock org above has no flow of its own, so the rows are made here, with the ids an org would list.
    const listed = [
      { type: 'Flow', fullName: 'Takeover', id: '300xx0000000001AAA' },
      { type: 'WorkflowRule', fullName: 'Secret_Plan__c.Takeover', id: '01Qxx0000000001AAA' },
      { type: 'CustomField', fullName: 'Secret_Plan__c.Takeover_Date__c', id: '00Nxx0000000001AAA' },
      { type: 'Flow', fullName: 'Invoice_After_Save', id: '300xx0000000002AAA' },
      { type: 'CustomField', fullName: 'Invoice__c.Paid_Date__c', id: '00Nxx0000000002AAA' },
    ];
    const end = (at: number, name: string): DependencyRow['from'] => ({
      type: listed[at]?.type ?? '',
      id: listed[at]?.id ?? '',
      name,
      namespace: null,
    });
    const rows: DependencyRow[] = [
      { from: end(0, 'Takeover'), to: end(2, 'Takeover_Date') },
      { from: end(0, 'Takeover'), to: end(4, 'Paid_Date') },
      { from: end(1, 'Takeover'), to: end(4, 'Paid_Date') },
      { from: end(3, 'Invoice_After_Save'), to: end(2, 'Takeover_Date') },
      // The one pair between two components of the fixture project. The answer key does not hold it.
      { from: end(3, 'Invoice_After_Save'), to: end(4, 'Paid_Date') },
    ];
    const { log } = collected();
    const lines = phaseLines(log, rows, listed, 2);
    expect(lines.slice(-3)).toEqual([
      'Pairs the Dependency API reports from a component of the types CustomApplication, CustomMetadata, EmailTemplate, FieldSet, Flow, Layout, QuickAction, RecordType, ReportType, WorkflowAlert, WorkflowFieldUpdate, WorkflowOutboundMessage, WorkflowRule, WorkflowTask that the answer key does not hold: 5.',
      '- Flow:invoice_after_save -> CustomField:invoice__c.paid_date__c',
      '- 4 pairs have a component that is not of the fixture project, and are not named.',
    ]);
    expectNothingForeign(lines.join('\n'));
  });

  it('counts what a snapshot holds of Account and Contact, and names none of their fields', () => {
    // Files as a retrieve of an org can hand them out: standard fields, a standard lookup that does and one that
    // does not name its relationship, fields of the org and of a package, a field of person accounts, a field of an
    // object whose name starts with Account, and the child relationship of the contacts: as the whole text of an
    // element of metadata, also with an attribute, as a word in a class and a page, and in a document, whose
    // elements are no words of the Metadata API and must not be named.
    const files = new Map([
      ['objects/Account/Account.object-meta.xml', '<CustomObject><sharingModel>Read</sharingModel></CustomObject>'],
      ['objects/Account/fields/Industry.field-meta.xml', '<CustomField><type>Picklist</type></CustomField>'],
      ['objects/Account/fields/ParentId.field-meta.xml', '<CustomField><type>Hierarchy</type></CustomField>'],
      ['objects/Account/fields/Takeover_Tier__c.field-meta.xml', '<CustomField><type>Text</type></CustomField>'],
      ['objects/Account/listViews/SecretPlanAccounts.listView-meta.xml', '<ListView><label>All</label></ListView>'],
      [
        'objects/AccountContactRelation/fields/Roles.field-meta.xml',
        '<CustomField><type>Picklist</type></CustomField>',
      ],
      ['objects/Contact/Contact.object-meta.xml', '<CustomObject><sharingModel>Read</sharingModel></CustomObject>'],
      [
        'objects/Contact/fields/AccountId.field-meta.xml',
        '<CustomField><type>Lookup</type><relationshipName>Account</relationshipName></CustomField>',
      ],
      [
        'objects/Contact/fields/Secret_Plan__c.field-meta.xml',
        '<CustomField><type>Lookup</type><relationshipName>Secret_Plans</relationshipName></CustomField>',
      ],
      ['objects/Contact/fields/Budget__Rating__c.field-meta.xml', '<CustomField><type>Number</type></CustomField>'],
      [
        'objects/PersonAccount/fields/Takeover_Score__pc.field-meta.xml',
        '<CustomField><type>Number</type></CustomField>',
      ],
      ['objects/Opportunity/fields/StageName.field-meta.xml', '<CustomField><type>Picklist</type></CustomField>'],
      [
        'reportTypes/Takeover_Contacts.reportType-meta.xml',
        '<ReportType><join><relationship> Contacts </relationship></join></ReportType>',
      ],
      [
        'reportTypes/Account_Contacts.reportType-meta.xml',
        '<ReportType><relationship>Contacts</relationship></ReportType>',
      ],
      [
        'flexipages/Takeover_Account.flexipage-meta.xml',
        '<FlexiPage><value>Contacts</value><label>Contacts</label><value>Opportunities</value></FlexiPage>',
      ],
      [
        'customMetadata/Takeover.Plan.md-meta.xml',
        '<CustomMetadata><values><field>Child__c</field><value xsi:type="xsd:string">Contacts</value></values></CustomMetadata>',
      ],
      ['classes/SecretPlan.cls', "String plan = '<a>Contacts</a>'; for (Contact c : account.Contacts) {}"],
      ['classes/SecretPlan.cls-meta.xml', '<ApexClass><status>Contacts and more</status></ApexClass>'],
      ['classes/BudgetContactsReport.cls', 'public class BudgetContactsReport {}'],
      ['pages/InvoiceStatement.page', '<apex:page><apex:relatedList list="Contacts"/></apex:page>'],
      ['documents/Deals/plan.xml', '<SecretPlanTakeover>Contacts</SecretPlanTakeover>'],
    ]);
    const log = publicLog(() => undefined);
    const lines = standardObjectLines(
      log,
      [...files.keys()],
      (path) => files.get(path) ?? '',
      new Set(['reportTypes/Account_Contacts.reportType-meta.xml', 'pages/InvoiceStatement.page']),
    );
    expect(lines).toEqual([
      '',
      'What the snapshot holds of the standard objects Account, Contact and PersonAccount:',
      'OBJECT         FILE OF THE OBJECT  STANDARD FIELDS  CUSTOM FIELDS  FIELDS THAT NAME A RELATIONSHIP  OTHER FILES',
      'Account        yes                 2                1              0                                1',
      'Contact        yes                 1                2              2                                0',
      'PersonAccount  no                  0                1              0                                0',
      'Files of standard fields of any object: 5. Of them, files that name a relationship (relationshipName): 1.',
      'The child relationship Contacts of the standard field Contact.AccountId, as the whole text of an element of a file of metadata: in 4 files, of which 1 of the fixture project. Files by the element: label 1, relationship 2, value 2.',
      'The word Contacts in another file: in 3 files, of which 1 of the fixture project. Files by the first folder: classes 1, documents 1, pages 1.',
    ]);
    expectNothingForeign(lines.join('\n'));
  });

  it('names no component of the org when the retrieves fail one after the other', async () => {
    const more = await withMore();
    // Every retrieve that hands out a file fails, down to the single component, until the snapshot stops.
    more.maxFiles = 0;
    const { log, text } = collected();
    await readOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output).toMatch(
      /- error RETRIEVE_FAILED: \d+ observations, about \d+ components, files or remarks\. Types: (?:[A-Za-z]+, )*[A-Za-z]+\. Codes of Salesforce: LIMIT_EXCEEDED \(\d+\)/,
    );
    expect(output).toMatch(/- info CHUNK_SPLIT: \d+ observations\. Codes of Salesforce: LIMIT_EXCEEDED \(\d+\)/);
    expect(output.split('\n').slice(-4)).toEqual([
      '::error::The snapshot of the test org did not end: SOURCE_READ_FAILED (RETRIEVES_FAILING).',
      'Code of Salesforce: LIMIT_EXCEEDED',
      'Unfinished snapshot: #1',
      'The message is not shown here. docs/cli.md lists the codes.',
    ]);
    expectNothingForeign(output);
  });
});

describe('asking the org what Salesforce knows about references', () => {
  type Row = Record<string, unknown>;
  /** An id of 18 characters, as the Tooling API gives it. */
  const id = (prefix: string, n: number): string => `${prefix}${String(n).padStart(12, '0')}AAA`;
  const INVOICE = id('01I', 1);
  const LINE = id('01I', 2);
  const PLAN = id('01I', 9);
  const FOREIGN = ['SecretPlan', 'Secret_Plan', 'Takeover', 'hidden'];

  const dependency = (
    type: string,
    from: string,
    name: string,
    refType: string,
    to: string,
    refName: string,
    namespace: string | null = null,
  ): Row => ({
    MetadataComponentId: from,
    MetadataComponentName: name,
    MetadataComponentNamespace: namespace,
    MetadataComponentType: type,
    RefMetadataComponentId: to,
    RefMetadataComponentName: refName,
    RefMetadataComponentNamespace: null,
    RefMetadataComponentType: refType,
  });

  /** What the compiler holds for a class: one variable, one method, and two classes it refers to. */
  const symbolTable = (name: string): Row => ({
    id: name,
    key: name,
    name,
    namespace: null,
    constructors: [],
    interfaces: [],
    innerClasses: [],
    properties: [],
    tableDeclaration: { name, type: name, modifiers: ['public'], location: { line: 1, column: 14 }, references: [] },
    variables: [
      {
        name: 'invoice',
        type: 'Invoice__c',
        location: { line: 8, column: 20 },
        references: [
          { line: 9, column: 9 },
          { line: 10, column: 9 },
        ],
      },
    ],
    methods: [
      {
        name: 'openInvoices',
        returnType: 'List<Invoice__c>',
        parameters: [{ name: 'accountId', type: 'Id' }],
        modifiers: ['public', 'static'],
        location: { line: 7, column: 36 },
        references: [{ line: 30, column: 16 }],
      },
    ],
    externalReferences: [
      {
        name: 'InvoiceSelector',
        namespace: null,
        methods: [{ name: 'byStatus', references: [{ line: 12, column: 32 }] }],
        variables: [],
        references: [],
      },
      {
        name: 'SecretPlan',
        namespace: null,
        methods: [],
        variables: [{ name: 'Amount__c', references: [{ line: 14, column: 5 }] }],
        references: [],
      },
    ],
  });

  /** The object of a field or of a rule, as a query that asks for its name gets it. */
  const object = (name: string): Row => ({ attributes: { type: 'EntityDefinition' }, QualifiedApiName: name });
  /** A custom field. The object is an id of a custom object, or the name of a standard object. */
  const field = (n: number, name: string, table: string, objectName: string, namespace: string | null = null): Row => ({
    Id: id('00N', n),
    DeveloperName: name,
    NamespacePrefix: namespace,
    TableEnumOrId: table.slice(0, 15),
    EntityDefinition: object(objectName),
  });

  /** A small org: parts of the fixture project, and a class, an object and a flow beside it. */
  const tables = (): Record<string, Row[]> => ({
    CustomObject: [
      { Id: INVOICE, DeveloperName: 'Invoice', NamespacePrefix: null },
      { Id: LINE, DeveloperName: 'Invoice_Line', NamespacePrefix: null },
      { Id: PLAN, DeveloperName: 'Secret_Plan', NamespacePrefix: null },
    ],
    CustomField: [
      field(1, 'Amount', INVOICE, 'Invoice__c'),
      field(2, 'Status', INVOICE, 'Invoice__c'),
      field(3, 'Status', LINE, 'Invoice_Line__c'),
      field(4, 'Tier', 'Account', 'Account'),
      field(5, 'Is_Key_Account', 'Account', 'Account'),
      field(6, 'Unused_Field', INVOICE, 'Invoice__c'),
      field(9, 'Takeover_Date', PLAN, 'Secret_Plan__c'),
    ],
    ValidationRule: [
      {
        Id: id('03d', 1),
        ValidationName: 'Locked_When_Paid',
        NamespacePrefix: null,
        EntityDefinitionId: INVOICE.slice(0, 15),
        EntityDefinition: object('Invoice__c'),
      },
    ],
    ApexClass: [
      { Id: id('01p', 1), Name: 'InvoiceService', NamespacePrefix: null, SymbolTable: symbolTable('InvoiceService') },
      { Id: id('01p', 2), Name: 'InvoiceSelector', NamespacePrefix: null, SymbolTable: null },
      { Id: id('01p', 9), Name: 'SecretPlan', NamespacePrefix: null, SymbolTable: symbolTable('SecretPlan') },
      // A class of a package with the name of a class of the fixture project.
      { Id: id('01p', 8), Name: 'InvoiceService', NamespacePrefix: 'hidden', SymbolTable: null },
    ],
    ApexTrigger: [{ Id: id('01q', 1), Name: 'InvoiceTrigger', NamespacePrefix: null }],
    MetadataComponentDependency: [
      // In the answer key.
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'CustomField', id('00N', 1), 'Amount'),
      dependency('ValidationRule', id('03d', 1), 'Locked_When_Paid', 'CustomField', id('00N', 2), 'Status'),
      dependency('CustomField', id('00N', 5), 'Is_Key_Account', 'CustomField', id('00N', 4), 'Tier'),
      dependency('ApexTrigger', id('01q', 1), 'InvoiceTrigger', 'CustomObject', INVOICE, 'Invoice'),
      // A class the org has no row for is found by its name, and a standard object by its name.
      dependency('ApexClass', id('01p', 3), 'InvoiceServiceTest', 'StandardEntity', 'Account', 'Account'),
      // Between components of the fixture project, and not in the answer key.
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'CustomField', id('00N', 3), 'Status'),
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'ApexClass', id('01p', 2), 'InvoiceSelector'),
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'CustomField', id('00N', 6), 'Unused_Field'),
      // With a component that is not of the fixture project.
      dependency('ApexClass', id('01p', 9), 'SecretPlan', 'CustomObject', PLAN, 'Secret_Plan'),
      dependency('ApexClass', id('01p', 9), 'SecretPlan', 'CustomField', id('00N', 9), 'Takeover_Date'),
      dependency('Flow', id('301', 1), 'Takeover', 'CustomField', id('00N', 1), 'Amount'),
      dependency('ApexClass', id('01p', 8), 'InvoiceService', 'CustomField', id('00N', 1), 'Amount', 'hidden'),
    ],
  });

  /** Rows of components that are not of the fixture project, each of another component of one type. */
  const many = (count: number, type: string, refType: string | null, to: string, refName: string): Row[] =>
    Array.from({ length: count }, (_, index) => ({
      ...dependency(type, id('01p', 100 + index), `SecretPlan${String(index)}`, refType ?? '', to, refName),
      RefMetadataComponentType: refType,
    }));

  /**
   * Makes the mock org answer the Tooling API from tables. It knows the filters the tool uses, gives at most
   * 2,000 rows of the Dependency API, and refuses the objects in `faults`, each with the code that is given.
   */
  function tooling(
    rows: Record<string, Row[]>,
    options: {
      faults?: Record<string, string>;
      /** The code the org refuses a query with, by its text. */
      fault?: (soql: string) => string | undefined;
      pageSize?: number;
    } = {},
  ) {
    const later = new Map<string, Row[]>();
    const asked: string[] = [];
    mock.intercept = (request) => {
      const found = /\/tooling\/query(?:\/(.+))?$/.exec(request.path);
      if (found === null) return undefined;
      let answer: Row[];
      if (found[1] !== undefined) {
        answer = later.get(found[1]) ?? [];
      } else {
        const soql = request.query.get('q') ?? '';
        asked.push(soql);
        const object = /FROM (\w+)/.exec(soql)?.[1] ?? '';
        const withSymbols = soql.includes('SymbolTable');
        const fault = options.fault?.(soql) ?? options.faults?.[withSymbols ? `${object}.SymbolTable` : object];
        if (fault !== undefined) {
          return {
            status: 400,
            body: JSON.stringify([{ message: `Refused for ${USERNAME} at ${mock.url}`, errorCode: fault }]),
          };
        }
        const type = /(?<!Ref)MetadataComponentType = '(\w+)'/.exec(soql)?.[1];
        const notTypes = /(?<!Ref)MetadataComponentType NOT IN \(([^)]*)\)/.exec(soql)?.[1];
        const target = /RefMetadataComponentType = '(\w+)'/.exec(soql)?.[1];
        const notTargets = /RefMetadataComponentType NOT IN \(([^)]*)\)/.exec(soql)?.[1];
        // Salesforce does not filter on a standard object as the type of a target, by name or in a list.
        if (target === 'StandardEntity' || (notTargets?.includes("'StandardEntity'") ?? false)) {
          return {
            status: 400,
            body: JSON.stringify([{ message: 'Refused.', errorCode: 'INVALID_TYPE_FOR_OPERATION' }]),
          };
        }
        const names = /\bName IN \(([^)]*)\)/.exec(soql)?.[1];
        const without = (list: string | undefined, value: unknown): boolean =>
          !(list?.includes(`'${String(value)}'`) ?? false);
        answer = (rows[object] ?? []).filter(
          (row) =>
            (names === undefined || !without(names, row['Name'])) &&
            (type === undefined || row['MetadataComponentType'] === type) &&
            without(notTypes, row['MetadataComponentType']) &&
            (target === undefined || row['RefMetadataComponentType'] === target) &&
            without(notTargets, row['RefMetadataComponentType']),
        );
        if (object === 'MetadataComponentDependency') answer = answer.slice(0, 2000);
        // A row holds only what the query asks for of these two.
        const left = [
          ...(withSymbols ? [] : ['SymbolTable']),
          ...(soql.includes('EntityDefinition.') ? [] : ['EntityDefinition']),
        ];
        answer = answer.map((row) => Object.fromEntries(Object.entries(row).filter(([name]) => !left.includes(name))));
      }
      const size = options.pageSize ?? answer.length;
      const rest = answer.slice(size);
      let next: string | undefined;
      if (rest.length > 0) {
        const locator = `01gPAGE-${String(later.size)}`;
        later.set(locator, rest);
        next = `/services/data/v66.0/tooling/query/${locator}`;
      }
      return {
        status: 200,
        body: JSON.stringify({
          size: answer.length - rest.length,
          totalSize: answer.length,
          done: rest.length === 0,
          nextRecordsUrl: next,
          records: answer.slice(0, size),
        }),
      };
    };
    return asked;
  }

  const expectNothingForeign = (output: string): void => {
    for (const name of FOREIGN) expect(output).not.toContain(name);
    expectNoSecret(output);
  };

  it('says which pairs of the answer key the Dependency API reports, and counts the rest of the org', async () => {
    const asked = tooling(tables());
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // The rows are read by the reader of the engine. It asks a small org for every row, then for the rows of each
    // of the 17 types it knows to refer, and for the rest (decision record 0069).
    expect(output).toContain('The reader of the engine sent 19 requests.');
    const ofRows = asked.filter((soql) => soql.includes('FROM MetadataComponentDependency'));
    expect(ofRows).toHaveLength(19);
    expect(ofRows[0]).toMatch(/ FROM MetadataComponentDependency$/);
    expect(ofRows.slice(1, -1).every((soql) => /WHERE MetadataComponentType = '[A-Za-z]+'$/.test(soql))).toBe(true);
    expect(ofRows.at(-1)).toMatch(/WHERE MetadataComponentType NOT IN \(/);
    expect(output).toContain(
      'Different rows in all: 12. No query was cut off or failed, and no answer shows that a row is missing.',
    );
    expect(output).not.toContain('::warning::');
    expect(output).toContain(
      'Rows read to find the names behind the ids: CustomObject 3, CustomField 7, ValidationRule 1, ApexClass 4, ApexTrigger 1, FlowDefinition 0, Flow 0.',
    );
    expect(output).toContain(
      'Rows between two components of the fixture project: 8, which are 8 pairs. Rows with a component that is not of it: 4.',
    );
    expect(output).toContain(
      'The rows with a component that is not of the fixture project, by type: ApexClass to CustomField 2, ApexClass to CustomObject 1, Flow to CustomField 1',
    );
    expect(output).toContain(
      'The answer key holds 643 pairs of a component and a component it refers to. The Dependency API reports 5 of them.',
    );
    expect(output).toMatch(/^ApexClass +CustomField +\d+ +1$/m);
    expect(output).toMatch(/^ApexClass +CustomObject \(of Salesforce\) +\d+ +1$/m);
    expect(output).toMatch(/^ValidationRule +CustomField +19 +1$/m);
    expect(output).toMatch(/^CustomField +GlobalValueSet +2 +0$/m);
    expect(output).toMatch(/^value-set +2 +0$/m);
    expect(output).toMatch(/^formula +\d+ +2$/m);
    expect(output).toMatch(/^probable +\d+ +0$/m);
    expect(output).toContain('- reported  ApexClass:invoiceservice -> CustomField:invoice__c.amount__c  (field, soql)');
    expect(output).toContain('- missing   ApexClass:invoiceservice -> CustomField:invoice__c.status__c  (field, soql)');
    expect(output).toContain('- reported  ApexTrigger:invoicetrigger -> CustomObject:invoice__c  (declaration)');
    expect(output).toContain('- reported  ApexClass:invoiceservicetest -> CustomObject:account  (dml, new, type)');
    // Every pair of the key has a line: the list is not cut off. The name of a layout holds a space.
    expect(
      output.split('\n').filter((line) => /^- (?:reported|by name|missing) {2,3}\S.* -> /.test(line)),
    ).toHaveLength(643);
    expect(output).toContain('- missing   Layout:invoice__c-invoice layout -> ApexPage:invoicedetail  (layout-item)');
    // Two fields are named Status. The id says which one the row is about.
    expect(output).toContain('Pairs the Dependency API reports that the answer key does not hold: 3.');
    expect(output).toContain('- ApexClass:invoiceservice -> ApexClass:invoiceselector');
    expect(output).toContain('- ApexClass:invoiceservice -> CustomField:invoice_line__c.status__c');
    expect(output).toContain(
      'Fields the answer key calls unreferenced: 11. The Dependency API reports a reference to 1 of them: CustomField:invoice__c.unused_field__c.',
    );
    // Every query names a type of component, never a component.
    for (const soql of asked) for (const name of FOREIGN) expect(soql).not.toContain(name);
    expectNothingForeign(output);
  });

  /**
   * An org with flows: one with an active version and a newer draft, one with one version, one of nothing but a
   * draft, one that is not of the fixture project, and one of a package with the name of a flow of it.
   */
  const withFlows = (): ReturnType<typeof tables> => {
    const org = tables();
    const flowId = (n: number): string => id('300', n);
    const version = (n: number): string => id('301', n);
    org['CustomField']?.push(field(7, 'Paid_Date', INVOICE, 'Invoice__c'));
    org['FlowDefinition'] = [
      // A flow with an active version and a newer draft, one with one version, and one of nothing but a draft.
      {
        Id: flowId(1),
        DeveloperName: 'Invoice_Recalculate',
        NamespacePrefix: null,
        ActiveVersionId: version(11),
        LatestVersionId: version(12),
      },
      {
        Id: flowId(2),
        DeveloperName: 'Invoice_After_Save',
        NamespacePrefix: null,
        ActiveVersionId: version(21),
        LatestVersionId: version(21),
      },
      {
        Id: flowId(3),
        DeveloperName: 'Invoice_Purge_Void',
        NamespacePrefix: null,
        ActiveVersionId: null,
        LatestVersionId: version(31),
      },
      // Not of the fixture project, and one of a package with the name of a flow of it.
      {
        Id: flowId(9),
        DeveloperName: 'Takeover',
        NamespacePrefix: null,
        ActiveVersionId: version(91),
        LatestVersionId: version(91),
      },
      {
        Id: flowId(8),
        DeveloperName: 'Invoice_Before_Save',
        NamespacePrefix: 'hidden',
        ActiveVersionId: version(81),
        LatestVersionId: version(81),
      },
    ];
    org['Flow'] = [
      { Id: version(10), DefinitionId: flowId(1), VersionNumber: 1, Status: 'Obsolete' },
      { Id: version(11), DefinitionId: flowId(1), VersionNumber: 2, Status: 'Active' },
      { Id: version(12), DefinitionId: flowId(1), VersionNumber: 3, Status: 'Draft' },
      { Id: version(21), DefinitionId: flowId(2), VersionNumber: 1, Status: 'Active' },
      { Id: version(31), DefinitionId: flowId(3), VersionNumber: 1, Status: 'Draft' },
      { Id: version(91), DefinitionId: flowId(9), VersionNumber: 4, Status: 'Active' },
      { Id: version(81), DefinitionId: flowId(8), VersionNumber: 1, Status: 'Active' },
    ];
    org['MetadataComponentDependency'] = [
      // The name of a row from a flow is not its API name here: the id says which flow it is.
      dependency('Flow', version(11), 'Recalculate an invoice', 'CustomField', id('00N', 1), 'Amount'),
      dependency('Flow', version(12), 'Recalculate an invoice', 'CustomField', id('00N', 1), 'Amount'),
      dependency('Flow', version(12), 'Recalculate an invoice', 'CustomField', id('00N', 7), 'Paid_Date'),
      dependency('Flow', version(21), 'After an invoice is saved', 'Flow', version(11), 'Recalculate an invoice'),
      dependency('Flow', flowId(2), 'After an invoice is saved', 'CustomField', id('00N', 2), 'Status'),
      dependency('Flow', version(91), 'Takeover', 'CustomField', id('00N', 1), 'Amount'),
      dependency('Flow', id('301', 500), 'Takeover', 'CustomField', id('00N', 1), 'Amount'),
      // A template is named without its folder, and the probe reads no names of templates.
      dependency(
        'WorkflowAlert',
        id('01W', 1),
        'Invoice_Overdue_Alert',
        'EmailTemplate',
        id('00X', 1),
        'Invoice_Overdue',
      ),
      // A rule and its field update, each written with its object: that is the whole name, and no guess.
      dependency(
        'WorkflowRule',
        id('01Q', 1),
        'Invoice__c.Stamp_Code_When_Paid',
        'WorkflowFieldUpdate',
        id('04Y', 1),
        'Invoice__c.Stamp_Legacy_Code',
      ),
    ];
    return org;
  };

  it('says which versions of its flows the org holds, and what the id of a row from a flow stands for', async () => {
    const asked = tooling(withFlows());
    const { log, text } = collected();
    await probeOrg(log, { env: environment(), pollMs: 5 });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(asked).toContain(
      'SELECT Id, DeveloperName, NamespacePrefix, ActiveVersionId, LatestVersionId FROM FlowDefinition',
    );
    expect(asked).toContain('SELECT Id, DefinitionId, VersionNumber, Status FROM Flow');
    expect(output).toContain('ApexTrigger 1, FlowDefinition 5, Flow 7.');
    const lines = output.split('\n');
    const head = lines.indexOf('The flows of the fixture project and their versions (FlowDefinition and Flow)');
    expect(lines.slice(head, lines.indexOf('The symbol tables of the compiler (ApexClass.SymbolTable)') - 1)).toEqual([
      'The flows of the fixture project and their versions (FlowDefinition and Flow)',
      'FLOW                   VERSIONS        ACTIVE  LATEST  STATE OF THE LATEST',
      'Invoice_After_Save     1               1       1       Active',
      'Invoice_Before_Save    not in the org',
      'Invoice_Desk_Actions   not in the org',
      'Invoice_Ledger_Notice  not in the org',
      'Invoice_Line_Orphan    not in the org',
      'Invoice_Object_Name    not in the org',
      'Invoice_Purge_Void     1               none    1       Draft',
      'Invoice_Recalculate    3               2       3       Draft',
      'Invoice_Review_Screen  not in the org',
      'Invoice_Sent_Process   not in the org',
      'Flows the org holds: 5, with 7 versions. Of the fixture project: 3 of 10.',
      'Rows of the Dependency API from a flow: 7. By the type the row writes and what its id stands for: Flow, a flow, not a version: 1; Flow, a version that is not the active one (Draft): 2; Flow, no flow and no version the org named: 1; Flow, the active version of a flow: 3.',
      'Rows to a flow: 1. By the type the row writes and what its id stands for: Flow, the active version of a flow: 1.',
      '- Rows from Invoice_After_Save: the flow itself 1, version 1 (Active) 1',
      '- Rows from Invoice_Purge_Void: none',
      '- Rows from Invoice_Recalculate: version 2 (Active) 1, version 3 (Draft) 2',
      'A draft of Invoice_Recalculate, as the tool that deploys sends it, reads Invoice__c.Paid_Date__c, which the version of the project does not. Rows from that flow to that field: 1, with the id of a version that is not the active one (Draft).',
    ]);
    // A row from a version of a flow is a pair of the flow, by its id.
    expect(output).toContain('- reported  Flow:invoice_recalculate -> CustomField:invoice__c.amount__c  (path)');
    expect(output).toContain('- reported  Flow:invoice_after_save -> Flow:invoice_recalculate  (action)');
    expect(output).toContain('- reported  Flow:invoice_after_save -> CustomField:invoice__c.status__c  (filter)');
    expect(output).toContain('- Flow:invoice_recalculate -> CustomField:invoice__c.paid_date__c\n');
    // Found by two names alone, so not counted as reported.
    expect(output).toContain(
      '- by name   WorkflowAlert:invoice__c.invoice_overdue_alert -> EmailTemplate:billing/invoice_overdue  (template)',
    );
    // Found by two whole names, each with its object.
    expect(output).toContain(
      '- reported  WorkflowRule:invoice__c.stamp_code_when_paid -> WorkflowFieldUpdate:invoice__c.stamp_legacy_code  (action)',
    );
    expect(output).toContain(
      'The rows with a component that is not of the fixture project, by type: Flow to CustomField 2',
    );
    expect(output).not.toContain('::warning::');
    expect(output).not.toContain('Recalculate an invoice');
    expectNothingForeign(output);
  });

  it('says that the flows could not be read when the org refuses the queries for them, and goes on', async () => {
    const asked = tooling(tables(), { faults: { FlowDefinition: 'INVALID_TYPE', Flow: 'INVALID_FIELD' } });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // A query that asks for no prefix of a package is asked once.
    expect(asked.filter((soql) => soql.endsWith(' FROM Flow'))).toHaveLength(1);
    expect(output).toContain('ApexTrigger 1, FlowDefinition failed (INVALID_TYPE), Flow failed (INVALID_FIELD).');
    expect(output).toContain(
      'The org answered neither the query for its flows (FlowDefinition) nor the one for their versions (Flow). Nothing is known about the flows of the fixture project. The line about the rows read to find the names has the code.',
    );
    expect(output).toContain('Invoice_Recalculate    unknown\n');
    expect(output).not.toContain('not in the org');
    expect(output).toContain(
      'Flows the org holds: unknown, with a number of versions that is not known. Of the fixture project: unknown of 10.',
    );
    expect(output).toContain(
      'The flow Invoice_Recalculate could not be found, because the flows could not be read, so nothing is said about a draft of it.',
    );
    expect(output.split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(output);
  });

  /** The lines of the probe about flows. */
  const aboutFlows = (output: string): string[] => {
    const lines = output.split('\n');
    return lines.slice(
      lines.indexOf('The flows of the fixture project and their versions (FlowDefinition and Flow)') + 1,
      lines.indexOf('The symbol tables of the compiler (ApexClass.SymbolTable)') - 1,
    );
  };

  it('says what the versions alone tell when the org refuses the query for its flows', async () => {
    tooling(withFlows(), { faults: { FlowDefinition: 'INVALID_TYPE' } });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain('ApexTrigger 1, FlowDefinition failed (INVALID_TYPE), Flow 7.');
    // No flow has a name, so no flow of the fixture project is found. A version says by its state whether it is
    // the active one.
    expect(aboutFlows(output)).toEqual([
      'The org did not answer the query for its flows (FlowDefinition). No version can be given to a flow, so nothing is said about the flows of the fixture project. The line about the rows read to find the names has the code.',
      'FLOW                   VERSIONS  ACTIVE  LATEST  STATE OF THE LATEST',
      'Invoice_After_Save     unknown',
      'Invoice_Before_Save    unknown',
      'Invoice_Desk_Actions   unknown',
      'Invoice_Ledger_Notice  unknown',
      'Invoice_Line_Orphan    unknown',
      'Invoice_Object_Name    unknown',
      'Invoice_Purge_Void     unknown',
      'Invoice_Recalculate    unknown',
      'Invoice_Review_Screen  unknown',
      'Invoice_Sent_Process   unknown',
      'Flows the org holds: unknown, with 7 versions. Of the fixture project: unknown of 10.',
      'Rows of the Dependency API from a flow: 7. By the type the row writes and what its id stands for: Flow, a version that is not the active one (Draft): 2; Flow, no flow and no version among those the org named, which are not all: 2; Flow, the active version of a flow: 3.',
      'Rows to a flow: 1. By the type the row writes and what its id stands for: Flow, the active version of a flow: 1.',
      'The flow Invoice_Recalculate could not be found, because the flows could not be read, so nothing is said about a draft of it.',
    ]);
    expect(output.split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(output);
  });

  it('says what the flows alone tell when the org refuses the query for their versions', async () => {
    tooling(withFlows(), { faults: { Flow: 'INVALID_FIELD' } });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain('ApexTrigger 1, FlowDefinition 5, Flow failed (INVALID_FIELD).');
    // A flow names its active and its latest version, so a row with one of the two ids is still given to the flow.
    expect(aboutFlows(output)).toEqual([
      'The org did not answer the query for the versions of its flows (Flow). Of a flow, only the ids of its active and of its latest version are known, and neither a number nor a state. The line about the rows read to find the names has the code.',
      'FLOW                   VERSIONS        ACTIVE   LATEST   STATE OF THE LATEST',
      'Invoice_After_Save     unknown         unknown  unknown  unknown',
      'Invoice_Before_Save    not in the org',
      'Invoice_Desk_Actions   not in the org',
      'Invoice_Ledger_Notice  not in the org',
      'Invoice_Line_Orphan    not in the org',
      'Invoice_Object_Name    not in the org',
      'Invoice_Purge_Void     unknown         none     unknown  unknown',
      'Invoice_Recalculate    unknown         unknown  unknown  unknown',
      'Invoice_Review_Screen  not in the org',
      'Invoice_Sent_Process   not in the org',
      'Flows the org holds: 5, with a number of versions that is not known. Of the fixture project: 3 of 10.',
      'Rows of the Dependency API from a flow: 7. By the type the row writes and what its id stands for: Flow, a flow, not a version: 1; Flow, no flow and no version among those the org named, which are not all: 1; Flow, the active version of a flow: 3; Flow, the latest version of a flow, which is not the active one: 2.',
      'Rows to a flow: 1. By the type the row writes and what its id stands for: Flow, the active version of a flow: 1.',
      '- Rows from Invoice_After_Save: the active version 1, the flow itself 1',
      '- Rows from Invoice_Purge_Void: none',
      '- Rows from Invoice_Recalculate: the active version 1, the latest version, which is not the active one 2',
      'A draft of Invoice_Recalculate, as the tool that deploys sends it, reads Invoice__c.Paid_Date__c, which the version of the project does not. Rows from that flow to that field: 1, with the id of the latest version of a flow, which is not the active one.',
    ]);
    // The pairs are found by the two ids a flow names, not by a name.
    expect(output).toContain('- reported  Flow:invoice_recalculate -> CustomField:invoice__c.amount__c  (path)');
    expect(output).toContain('- reported  Flow:invoice_after_save -> Flow:invoice_recalculate  (action)');
    expect(output).toContain('- Flow:invoice_recalculate -> CustomField:invoice__c.paid_date__c\n');
    expectNothingForeign(output);
  });

  describe('asking for the flow with a draft by the numbers of its versions', () => {
    // The mock org makes a definition of every flow. Here the org hands out the one a test gives it, or none.
    beforeEach(() => {
      metadata.withheld.add(`FlowDefinition:${FLOW_WITH_DRAFT}`);
    });
    /** The lines of the probe about the versions by number. */
    const aboutVersions = (output: string): string[] => {
      const lines = output.split('\n');
      const head = lines.findIndex((line) => line.startsWith('The versions of the flow '));
      return head === -1 ? [] : lines.slice(head, lines.indexOf('', head));
    };
    const NAME = `Flow:${FLOW_WITH_DRAFT}`;
    const FILE = `flows/${FLOW_WITH_DRAFT}.flow`;
    const activeFile = (): string => fixtureFiles().get(`${FILE}-meta.xml`)?.toString('utf8') ?? '';
    const draftFile = (): string => DRAFT_CHANGES.reduce((flow, [from, to]) => flow.replace(from, to), activeFile());
    const definitionFile = (active: number | null): string =>
      '<?xml version="1.0" encoding="UTF-8"?>\n<FlowDefinition xmlns="http://soap.sforce.com/2006/04/metadata">\n' +
      (active === null ? '' : `    <activeVersionNumber>${String(active)}</activeVersionNumber>\n`) +
      '</FlowDefinition>\n';
    const size = (file: string): string => String(Buffer.byteLength(file));
    /** The org answers a name with one file. */
    const hands = (fullName: string, path: string, text: string): void => {
      metadata.handedOut.set(fullName, { path, text });
    };
    const definition = (active: number | null): void => {
      hands(
        `FlowDefinition:${FLOW_WITH_DRAFT}`,
        `flowDefinitions/${FLOW_WITH_DRAFT}.flowDefinition`,
        definitionFile(active),
      );
    };
    const HEAD = [
      'The versions of the flow Invoice_Recalculate, asked for by name and by number (retrieves of the Metadata API)',
      'The Tooling API says that the org holds 3 versions of it with a number: 1 (Obsolete), 2 (Active), 3 (Draft). The active one: 2.',
      'Each name is asked for in a retrieve of its own, with API version 66.0.',
    ];
    const DRAFT_BY_NAME = `- Flow Invoice_Recalculate: the retrieve ended as Succeeded. 1 file came back: flows/Invoice_Recalculate.flow, ${size(draftFile())} bytes, with the state Draft: the draft.`;
    const notFound = (fullName: string): string =>
      `- Flow ${fullName}: the retrieve ended as Succeeded. Salesforce remarked that it cannot find it. No file of the flow or of its definition came back.`;
    const SCOPE = ' That is what the test org did, with API version 66.0. No other org and no other version was asked.';
    const requests = (count: number): string =>
      `Requests to the Metadata API for this: ${String(count)}. A request that was sent again after no answer is counted once.`;
    const probed = async (options: { retrieveMs?: number } = {}): Promise<{ lines: string[]; output: string }> => {
      metadata.retrieves.length = 0;
      const { log, text } = collected();
      await probeOrg(log, { env: environment(), pollMs: 2, ...options });
      const output = text();
      expect(log.failed ? log.lines : []).toEqual([]);
      expectNothingForeign(output);
      return { lines: aboutVersions(output), output };
    };

    it('says that the active version comes back for its number, where the org hands out a version by its number', async () => {
      tooling(withFlows());
      // The org of run 21: by the name alone it hands out the draft. Version 1 is no longer to be had.
      hands(NAME, FILE, draftFile());
      definition(2);
      hands(`${NAME}-2`, `flows/${FLOW_WITH_DRAFT}-2.flow`, activeFile());
      hands(`${NAME}-3`, FILE, draftFile());
      const { lines, output } = await probed();
      // One name per retrieve: the active version first, then from the newest down, and the control last.
      expect(metadata.retrieves).toEqual([
        ['Flow:Invoice_Recalculate'],
        ['FlowDefinition:Invoice_Recalculate'],
        ['Flow:Invoice_Recalculate-2'],
        ['Flow:Invoice_Recalculate-3'],
        ['Flow:Invoice_Recalculate-1'],
        ['Flow:Invoice_Recalculate-4'],
      ]);
      expect(lines).toEqual([
        ...HEAD,
        DRAFT_BY_NAME,
        `- FlowDefinition Invoice_Recalculate: the retrieve ended as Succeeded. 1 file came back: flowDefinitions/Invoice_Recalculate.flowDefinition, ${size(definitionFile(2))} bytes, which names version 2 as the active one.`,
        `- Flow Invoice_Recalculate-2: the retrieve ended as Succeeded. 1 file came back: flows/Invoice_Recalculate-2.flow, ${size(activeFile())} bytes, with the state Active: the version that was sent as active.`,
        `- Flow Invoice_Recalculate-3: the retrieve ended as Succeeded. 1 file came back: flows/Invoice_Recalculate.flow, ${size(draftFile())} bytes, with the state Draft: the draft.`,
        notFound('Invoice_Recalculate-1'),
        notFound('Invoice_Recalculate-4'),
        'What it comes to:',
        '- Asked for by its name, Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        '- The file of the FlowDefinition names version 2 as the active one. The Tooling API says 2, which is the same.',
        '- Asked for by the number of its active version (2), Salesforce handed out: flows/Invoice_Recalculate-2.flow, which is the version that was sent as active.',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: no file of the flow, with the remark that what was asked for cannot be found.',
        `The org hands out the active version when it is asked for by its number: by the name alone it gives the draft, by the number of the active version the version that was sent as active, and by a number it holds no version for no file.${SCOPE}`,
        requests(18),
      ]);
      // The part stands after the symbol tables and before the count of the requests to the Tooling API.
      expect(output.indexOf('Triggers asked for')).toBeGreaterThan(-1);
      expect(output.indexOf('The versions of the flow ')).toBeGreaterThan(output.indexOf('Triggers asked for'));
      expect(output.split('\n').at(-1)).toMatch(/^Requests to the Tooling API: \d+\./);
    });

    it('says that the number plays no part, where the org answers every name with the latest version', async () => {
      tooling(withFlows());
      hands(NAME, FILE, draftFile());
      definition(2);
      for (const number of [1, 2, 3, 4]) hands(`${NAME}-${String(number)}`, FILE, draftFile());
      const { lines } = await probed();
      expect(lines.slice(-6)).toEqual([
        '- Asked for by its name, Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        '- The file of the FlowDefinition names version 2 as the active one. The Tooling API says 2, which is the same.',
        '- Asked for by the number of its active version (2), Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        `The org hands out the draft also when it is asked for the number of the active version: the number plays no part.${SCOPE}`,
        requests(18),
      ]);
    });

    it('says that the active version does not come back, where the org knows no name with a number', async () => {
      tooling(withFlows());
      hands(NAME, FILE, draftFile());
      // Salesforce writes 0 for a flow without an active version. That is no number of a version.
      definition(0);
      const { lines } = await probed();
      expect(metadata.retrieves.slice(2)).toEqual([
        ['Flow:Invoice_Recalculate-2'],
        ['Flow:Invoice_Recalculate-3'],
        ['Flow:Invoice_Recalculate-1'],
        ['Flow:Invoice_Recalculate-4'],
      ]);
      expect(lines[4]).toBe(
        `- FlowDefinition Invoice_Recalculate: the retrieve ended as Succeeded. 1 file came back: flowDefinitions/Invoice_Recalculate.flowDefinition, ${size(definitionFile(0))} bytes, which names no active version.`,
      );
      expect(lines.slice(5, 9)).toEqual(
        [2, 3, 1, 4].map((number) => notFound(`Invoice_Recalculate-${String(number)}`)),
      );
      expect(lines.slice(-6)).toEqual([
        '- Asked for by its name, Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        '- The file of the FlowDefinition names no active version. The Tooling API says 2.',
        '- Asked for by the number of its active version (2), Salesforce handed out: no file of the flow, with the remark that what was asked for cannot be found.',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: no file of the flow, with the remark that what was asked for cannot be found.',
        `The org does not hand out the active version when it is asked for by its number: no file came back.${SCOPE}`,
        requests(18),
      ]);
    });

    it('says that it cannot tell, where the org hands out the active version for the name alone', async () => {
      tooling(withFlows());
      // The mock org with the file of the project for the name, and without a definition. It answers one number
      // with a file of another name, one with a file whose state is no word of the Metadata API, and the
      // number of the active version with the file of the project.
      hands(`${NAME}-2`, FILE, activeFile());
      hands(`${NAME}-3`, 'flows/Takeover.flow', draftFile());
      hands(`${NAME}-1`, FILE, draftFile().replace('<status>Draft</status>', '<status>Takeover</status>'));
      const { lines } = await probed();
      expect(lines.slice(3)).toEqual([
        `- Flow Invoice_Recalculate: the retrieve ended as Succeeded. 1 file came back: flows/Invoice_Recalculate.flow, ${size(activeFile())} bytes, with the state Active: the version that was sent as active.`,
        '- FlowDefinition Invoice_Recalculate: the retrieve ended as Succeeded. Salesforce remarked that it cannot find it. No file of the flow or of its definition came back.',
        `- Flow Invoice_Recalculate-2: the retrieve ended as Succeeded. 1 file came back: flows/Invoice_Recalculate.flow, ${size(activeFile())} bytes, with the state Active: the version that was sent as active.`,
        '- Flow Invoice_Recalculate-3: the retrieve ended as Succeeded. No file of the flow or of its definition came back. 1 file with another name came back.',
        expect.stringMatching(
          /^- Flow Invoice_Recalculate-1: the retrieve ended as Succeeded\. 1 file came back: flows\/Invoice_Recalculate\.flow, \d+ bytes, with a state that is not shown: neither of the two: of the 3 places the draft differs in, it has 2 as the draft has them and 0 as the version that was sent as active\.$/,
        ),
        notFound('Invoice_Recalculate-4'),
        'What it comes to:',
        '- Asked for by its name, Salesforce handed out: flows/Invoice_Recalculate.flow, which is the version that was sent as active.',
        '- The file of the FlowDefinition did not come back. The Tooling API says 2.',
        '- Asked for by the number of its active version (2), Salesforce handed out: flows/Invoice_Recalculate.flow, which is the version that was sent as active.',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: no file of the flow, with the remark that what was asked for cannot be found.',
        'This run cannot say whether the active version can be asked for by its number: asked for by its name alone, the org did not hand out the draft, so a version that is asked for by its number cannot be told from the latest one.',
        requests(18),
      ]);
    });

    it('goes by the number of the Tooling API where the definition names another, and says what both gave', async () => {
      tooling(withFlows());
      hands(NAME, FILE, draftFile());
      definition(1);
      hands(`${NAME}-2`, `flows/${FLOW_WITH_DRAFT}-2.flow`, activeFile());
      // A file for the control: the number is not shown to be what decides.
      hands(`${NAME}-4`, FILE, draftFile());
      const { lines } = await probed();
      expect(metadata.retrieves.slice(2)).toEqual([
        ['Flow:Invoice_Recalculate-2'],
        ['Flow:Invoice_Recalculate-1'],
        ['Flow:Invoice_Recalculate-3'],
        ['Flow:Invoice_Recalculate-4'],
      ]);
      expect(lines.slice(-7)).toEqual([
        '- Asked for by its name, Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        '- The file of the FlowDefinition names version 1 as the active one. The Tooling API says 2, which is another number.',
        '- Asked for by the number of its active version (2), Salesforce handed out: flows/Invoice_Recalculate-2.flow, which is the version that was sent as active.',
        '- Asked for by the number the definition names (1), Salesforce handed out: no file of the flow, with the remark that what was asked for cannot be found.',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: flows/Invoice_Recalculate.flow, which is the draft.',
        'By the number of the active version the org handed out the version that was sent as active, and the answer for a number it holds no version for does not confirm that the number is what decides. The lines above say what came back.',
        requests(18),
      ]);
    });

    it('asks for five numbers at most, the active and the newest first, and names the ones it left out', async () => {
      const org = withFlows();
      const flow = id('300', 1);
      const version = (n: number): string => id('301', 100 + n);
      org['Flow'] = [
        ...(org['Flow'] ?? []).filter((row) => row['DefinitionId'] !== flow),
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
          Id: version(n),
          DefinitionId: flow,
          VersionNumber: n,
          Status: n === 7 ? 'Active' : n === 8 ? 'Draft' : 'Obsolete',
        })),
        // A version without a number is counted and not asked for.
        { Id: version(9), DefinitionId: flow, VersionNumber: null, Status: 'Takeover' },
      ];
      org['FlowDefinition'] = (org['FlowDefinition'] ?? []).map((row) =>
        row['Id'] === flow ? { ...row, ActiveVersionId: version(7), LatestVersionId: version(8) } : row,
      );
      tooling(org);
      hands(NAME, FILE, draftFile());
      const { lines } = await probed();
      expect(lines[1]).toBe(
        'The Tooling API says that the org holds 8 versions of it with a number: 1 (Obsolete), 2 (Obsolete), 3 (Obsolete), 4 (Obsolete), 5 (Obsolete), 6 (Obsolete), 7 (Active), 8 (Draft). 1 more has no number that can be asked for. The active one: 7.',
      );
      expect(metadata.retrieves.slice(2)).toEqual([
        ['Flow:Invoice_Recalculate-7'],
        ['Flow:Invoice_Recalculate-8'],
        ['Flow:Invoice_Recalculate-6'],
        ['Flow:Invoice_Recalculate-5'],
        ['Flow:Invoice_Recalculate-4'],
        ['Flow:Invoice_Recalculate-9'],
      ]);
      expect(lines).toContain('Not asked for by their number, because at most 5 are: 3 versions, 3, 2, 1.');
      expect(lines.at(-1)).toBe(requests(24));
    });

    it('says that nothing is known of a retrieve that was refused, failed or did not end, and starts no other', async () => {
      tooling(withFlows());
      const tables = mock.intercept;
      let started = 0;
      mock.intercept = (request) => {
        if (!request.body.includes('<retrieve>')) return tables?.(request);
        started += 1;
        // The first retrieve is refused. The others are started.
        return started === 1 ? soapFault('INSUFFICIENT_ACCESS', `no access for ${USERNAME}`) : undefined;
      };
      // The second retrieve never ends.
      metadata.hold = true;
      const first = await probed({ retrieveMs: 10 });
      expect(metadata.retrieves).toEqual([['FlowDefinition:Invoice_Recalculate']]);
      expect(first.lines.slice(3, -1)).toEqual([
        '- Flow Invoice_Recalculate: the retrieve was refused or not answered (INSUFFICIENT_ACCESS).',
        '- FlowDefinition Invoice_Recalculate: the retrieve did not end in time.',
        '- Flow Invoice_Recalculate-2: not asked for, because a retrieve before it did not end in time.',
        '- Flow Invoice_Recalculate-3: not asked for, because a retrieve before it did not end in time.',
        '- Flow Invoice_Recalculate-1: not asked for, because a retrieve before it did not end in time.',
        '- Flow Invoice_Recalculate-4: not asked for, because a retrieve before it did not end in time.',
        'What it comes to:',
        '- Asked for by its name, Salesforce handed out: nothing is known, because the retrieve was refused or not answered (INSUFFICIENT_ACCESS).',
        '- The file of the FlowDefinition: nothing is known, because the retrieve did not end in time. The Tooling API says 2.',
        '- Asked for by the number of its active version (2), Salesforce handed out: nothing is known, because it was not asked for.',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: nothing is known, because it was not asked for.',
        'This run cannot say whether the active version can be asked for by its number: asked for by its name alone, the org did not hand out the draft, so a version that is asked for by its number cannot be told from the latest one.',
      ]);
      expect(first.output.split('\n').at(-1)).toMatch(/^Requests to the Tooling API: \d+\./);

      // The retrieve for the number of the active version is refused: the name alone gave the draft, and still
      // nothing is said about the number.
      mock.intercept = (request) =>
        request.body.includes('<retrieve>') && request.body.includes(`${FLOW_WITH_DRAFT}-2<`)
          ? soapFault('INSUFFICIENT_ACCESS', `no access for ${USERNAME}`)
          : tables?.(request);
      metadata.hold = false;
      hands(NAME, FILE, draftFile());
      const second = await probed();
      expect(second.lines).toContain(
        '- Flow Invoice_Recalculate-2: the retrieve was refused or not answered (INSUFFICIENT_ACCESS).',
      );
      expect(second.lines.slice(-4, -1)).toEqual([
        '- Asked for by the number of its active version (2), Salesforce handed out: nothing is known, because the retrieve was refused or not answered (INSUFFICIENT_ACCESS).',
        '- Asked for by a number the org holds no version for (4), Salesforce handed out: no file of the flow, with the remark that what was asked for cannot be found.',
        'This run does not say whether the active version can be asked for by its number: it was not asked for that way, or the retrieve gave no answer.',
      ]);

      // A retrieve that Salesforce ends as failed: the mock org refuses one that holds a file.
      mock.intercept = tables;
      metadata.handedOut.clear();
      metadata.maxFiles = 0;
      const third = await probed();
      expect(third.lines[3]).toBe('- Flow Invoice_Recalculate: the retrieve ended as Failed (LIMIT_EXCEEDED).');
      expect(third.lines).toContain(
        '- Asked for by its name, Salesforce handed out: nothing is known, because the retrieve ended as Failed (LIMIT_EXCEEDED).',
      );
    });

    it('does not ask where the org did not say which versions of the flow it holds', async () => {
      tooling(withFlows(), { faults: { Flow: 'INVALID_FIELD' } });
      const { lines, output } = await probed();
      expect(metadata.retrieves).toEqual([]);
      expect(lines).toEqual([]);
      expect(output).toContain(
        'The flow Invoice_Recalculate was not asked for by the numbers of its versions: the org did not say that it holds the flow, or which versions of it.',
      );
    });
  });

  it('says what the symbol tables of the compiler hold for the classes of the fixture project', async () => {
    const asked = tooling(tables(), { faults: { 'ApexTrigger.SymbolTable': 'INVALID_FIELD' }, pageSize: 2 });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // Only classes with a name of the fixture project are asked for. One of them is of a package.
    expect(asked.filter((soql) => soql.includes('SymbolTable FROM ApexClass'))).toEqual([
      expect.stringMatching(/ FROM ApexClass WHERE Name IN \('[A-Za-z]+'(, '[A-Za-z]+'){35}\)$/),
    ]);
    expect(output).toMatch(
      /Classes with a name of the fixture project: 3 in 2 pages, after \d+\.\d s\. With a symbol table: 1\./,
    );
    expect(output).toContain('Classes of the fixture project: 36. Found: 2. With a symbol table: 1.');
    expect(output).toMatch(/^InvoiceSelector +no symbol table$/m);
    expect(output).toMatch(/^InvoiceService +1 +0 +0 +1 +0 +2 +5$/m);
    expect(output).toContain(
      'Fields of a symbol table: constructors, externalReferences, id, innerClasses, interfaces, key, methods, name, namespace, properties, tableDeclaration, variables.',
    );
    expect(output).toContain(
      'Places of use the symbol tables hold (entries of "references"): 5. External references: 2.',
    );
    expect(output).toContain('- InvoiceService to InvoiceSelector: methods 1, variables 0, places 1');
    // The class beside the fixture project is not named, also where a class of the fixture project refers to it.
    expect(output).toContain('- InvoiceService to (not shown): methods 0, variables 1, places 1');
    expect(output).toContain(
      'Texts in the symbol tables that name a custom field of the fixture project: 1. That name one of its custom objects and no field: 2.',
    );
    expect(output).toContain(
      '- externalReferences.variables.name: 1 with a field, 0 with an object only, for example Amount__c',
    );
    expect(output).toContain(
      '- methods.returnType: 0 with a field, 1 with an object only, for example List<Invoice__c>',
    );
    expect(output).toContain('- InvoiceService.openInvoices(Id): List<Invoice__c>');
    expect(output).toContain('Triggers cannot be asked for with a symbol table (INVALID_FIELD).');
    expect(output).toMatch(/Requests to the Tooling API: \d+\. A request the library sent again/);
    expectNothingForeign(output);
  });

  it('asks for every class when the org refuses the query by the names of the classes', async () => {
    tooling(tables(), { fault: (soql) => (soql.includes('Name IN') ? 'MALFORMED_QUERY' : undefined) });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain(
      'The query for the classes by their names failed (MALFORMED_QUERY). Every class of the org is asked for.',
    );
    expect(output).toMatch(/Classes: 4 in 1 page, after \d+\.\d s\. With a symbol table: 2\./);
    expect(output).toContain('Classes of the fixture project: 36. Found: 2. With a symbol table: 1.');
    expectNothingForeign(output);
  });

  it('says when rows are still missing after the engine asked per type and per pair of types', async () => {
    const org = tables();
    org['MetadataComponentDependency'] = [
      ...many(2050, 'ApexClass', 'CustomField', id('00N', 9), 'Takeover_Date'),
      // Behind the limit: a type of target that the first queries do not show, and the rows of the fixture project.
      ...many(30, 'ApexClass', 'CustomLabel', id('101', 1), 'Takeover'),
      ...(org['MetadataComponentDependency'] ?? []),
    ];
    tooling(org);
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // The pair of types that is at the limit cannot be asked for per component here: this tool takes no
    // snapshot, so it has no ids the org listed. What is behind the limit elsewhere is found: beside the 2,000
    // rows of the pair, the 30 rows to the other type of target and 7 of the 12 rows of the small org. The
    // other 5 are of the pair that is cut off.
    expect(output).toContain(
      'Different rows in all: 2037. 1 query was cut off or failed, so rows are missing, or may be.',
    );
    expect(output).toContain(
      'The answer key holds 643 pairs of a component and a component it refers to. The Dependency API reports 4 of them.',
    );
    // The step does not fail for it, and says at its end that the answer is not whole.
    expect(output.split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(output);
  });

  it('counts a query that failed where its rows can be missing', async () => {
    // The org refuses every query for the rows of the classes: the one for all of them, and the ones for their
    // parts, which the reader asks for then. With no part answered, what is left is the query for all of them, and
    // that one is counted. The first query gave the rows of the classes all the same, but it never stands for the
    // org: an answer can be cut off below the limit (decision record 0069).
    const org = tables();
    tooling(org, {
      fault: (soql) => (soql.includes("MetadataComponentType = 'ApexClass'") ? 'UNKNOWN_EXCEPTION' : undefined),
    });
    const first = collected();
    await probeOrg(first.log, { env: environment() });
    expect(first.log.failed).toBe(false);
    expect(first.text()).toContain(
      '1 query was cut off or failed (UNKNOWN_EXCEPTION), so rows are missing, or may be.',
    );
    expect(first.text().split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(first.text());

    // The classes are at the limit, and the org refuses the query for one type of target.
    org['MetadataComponentDependency'] = [
      ...many(2050, 'ApexClass', 'CustomField', id('00N', 9), 'Takeover_Date'),
      ...(tables()['MetadataComponentDependency'] ?? []),
    ];
    tooling(org, {
      fault: (soql) => (soql.endsWith("RefMetadataComponentType = 'CustomField'") ? 'UNKNOWN_EXCEPTION' : undefined),
    });
    const second = collected();
    await probeOrg(second.log, { env: environment() });
    expect(second.log.failed).toBe(false);
    expect(second.text()).toContain(
      '1 query was cut off or failed (UNKNOWN_EXCEPTION), so rows are missing, or may be.',
    );
    expectNothingForeign(second.text());

    // The classes are at the limit, and no row says of which type a target is.
    org['MetadataComponentDependency'] = many(2100, 'ApexClass', null, id('00N', 9), 'Takeover_Date');
    tooling(org);
    const third = collected();
    await probeOrg(third.log, { env: environment() });
    expect(third.text()).toContain(
      'Different rows in all: 2000. 1 query was cut off or failed, so rows are missing, or may be.',
    );
    expectNothingForeign(third.text());
  });

  it('asks the Dependency API per type when the first query gave few rows, and tells a field of a package apart', async () => {
    const org = tables();
    // A field of a package with the name of a field of the fixture project.
    org['CustomField']?.push(field(7, 'Amount', INVOICE, 'Invoice__c', 'hidden'));
    org['MetadataComponentDependency']?.push(
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'CustomField', id('00N', 7), 'Amount'),
    );
    const asked = tooling(org, {
      // One object has no field for the prefix of a package.
      fault: (soql) => (/NamespacePrefix.* FROM ValidationRule/.test(soql) ? 'INVALID_FIELD' : undefined),
    });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // The query for every row, one for each type that is known to refer, and one for the rest.
    expect(asked.filter((soql) => soql.includes('FROM MetadataComponentDependency'))).toHaveLength(19);
    expect(output).toContain(
      'Different rows in all: 13. No query was cut off or failed, and no answer shows that a row is missing.',
    );
    expect(output).toContain(
      'Rows read to find the names behind the ids: CustomObject 3, CustomField 8, ValidationRule 1 without NamespacePrefix (INVALID_FIELD), ApexClass 4, ApexTrigger 1, FlowDefinition 0, Flow 0.',
    );
    // The field of the package is not the field of the fixture project.
    expect(output).toContain(
      'Rows between two components of the fixture project: 8, which are 8 pairs. Rows with a component that is not of it: 5.',
    );
    expect(output).not.toContain('::warning::');
    expectNothingForeign(output);
  });

  const RULE_TYPE = id('01I', 3);
  const SECRET_TYPE = id('01I', 8);
  const RULE = id('03d', 2);
  const RECORD = id('m00', 1);

  /**
   * The small org with the custom metadata type of the fixture project, the rule that names a record of it, and
   * a type beside it. A row about a record has the name of the custom metadata type as its type, as the test
   * org gave it on 15 November 2026. That its name is the record alone is an assumption: the log shows no name.
   */
  const withCustomMetadata = (): Record<string, Row[]> => {
    const org = tables();
    org['CustomObject']?.push(
      { Id: RULE_TYPE, DeveloperName: 'Billing_Rule', NamespacePrefix: null },
      { Id: SECRET_TYPE, DeveloperName: 'Secret_Rule', NamespacePrefix: null },
    );
    org['CustomField']?.push(
      field(10, 'Max_Amount', RULE_TYPE, 'Billing_Rule__mdt'),
      field(11, 'Takeover_Limit', SECRET_TYPE, 'Secret_Rule__mdt'),
    );
    org['ValidationRule']?.push({
      Id: RULE,
      ValidationName: 'Large_Amount_Needs_Permission',
      NamespacePrefix: null,
      EntityDefinitionId: INVOICE.slice(0, 15),
      EntityDefinition: object('Invoice__c'),
    });
    org['MetadataComponentDependency']?.push(
      // In the answer key: the field of the type and the record.
      dependency('ValidationRule', RULE, 'Large_Amount_Needs_Permission', 'CustomField', id('00N', 10), 'Max_Amount'),
      dependency('ValidationRule', RULE, 'Large_Amount_Needs_Permission', 'Billing_Rule__mdt', RECORD, 'Default'),
      // Not in the answer key: the type itself, from the rule and from the record.
      dependency('ValidationRule', RULE, 'Large_Amount_Needs_Permission', 'CustomObject', RULE_TYPE, 'Billing_Rule'),
      dependency('Billing_Rule__mdt', RECORD, 'Default', 'CustomObject', RULE_TYPE, 'Billing_Rule'),
      // From a class of the fixture project to a record it does not hold, of its type and of a type beside it,
      // and to a record of its name whose type has a prefix of a package or another type before the dot.
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'BILLING_RULE__MDT', id('m00', 2), 'Takeover'),
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'Secret_Rule__mdt', id('m01', 1), 'Default'),
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'hidden__Billing_Rule__mdt', id('m02', 1), 'Default'),
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'Billing_Rule__mdt', id('m00', 3), 'Secret_Rule.Default'),
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'Secret Rule', id('m03', 1), 'Default'),
      dependency('ApexClass', id('01p', 9), 'SecretPlan', 'CustomField', id('00N', 11), 'Takeover_Limit'),
    );
    return org;
  };

  it('names a custom metadata type as the org does, and finds a record of it by the type and its name', async () => {
    const asked = tooling(withCustomMetadata());
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(asked).toContain(
      'SELECT Id, DeveloperName, NamespacePrefix, TableEnumOrId, EntityDefinition.QualifiedApiName FROM CustomField',
    );
    expect(asked).toContain(
      'SELECT Id, ValidationName, NamespacePrefix, EntityDefinitionId, EntityDefinition.QualifiedApiName FROM ValidationRule',
    );
    expect(output).toContain(
      'Rows read to find the names behind the ids: CustomObject 5, CustomField 9, ValidationRule 2, ApexClass 4, ApexTrigger 1, FlowDefinition 0, Flow 0.',
    );
    expect(output).toContain('Custom objects: 5. A field or a rule of the object gave the name of 5.\n');
    expect(output).toContain(
      '- reported  ValidationRule:invoice__c.large_amount_needs_permission -> CustomField:billing_rule__mdt.max_amount__c  (formula)',
    );
    expect(output).toContain(
      '- reported  ValidationRule:invoice__c.large_amount_needs_permission -> CustomMetadata:billing_rule.default  (formula)',
    );
    expect(output).toMatch(/^ValidationRule +CustomMetadata +1 +1$/m);
    expect(output).toContain(
      '- reported  ValidationRule:invoice__c.locked_when_paid -> CustomField:invoice__c.status__c',
    );
    // A record refers to its type, and the key holds that.
    expect(output).toContain(
      '- reported  CustomMetadata:billing_rule.default -> CustomObject:billing_rule__mdt  (record-of)',
    );
    // The type itself, which the key does not hold as a target of the rule.
    expect(output).toContain('Pairs the Dependency API reports that the answer key does not hold: 4.');
    expect(output).toContain(
      '- ValidationRule:invoice__c.large_amount_needs_permission -> CustomObject:billing_rule__mdt\n',
    );
    // A record that is not of the fixture project is counted, under the type where that is one of the project.
    expect(output).toContain(
      'The rows with a component that is not of the fixture project, by type: ApexClass to (a type that is not shown, and ends in __mdt) 2, ApexClass to (a type that is not shown) 1, ApexClass to billing_rule__mdt (a custom metadata type of the fixture project) 2, ApexClass to CustomField 3, ApexClass to CustomObject 1, Flow to CustomField 1',
    );
    expect(output).not.toContain('CustomMetadata:billing_rule.takeover');
    expect(output).not.toContain('::warning::');
    expect(output).not.toMatch(/secret_rule/i);
    expect(output).not.toContain('BILLING_RULE');
    expectNothingForeign(output);
  });

  it('finds a record whose name holds its type, in the two ways the API may write it', async () => {
    const org = withCustomMetadata();
    org['MetadataComponentDependency'] = [
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'Billing_Rule__mdt', RECORD, 'Billing_Rule.Default'),
      dependency('ApexClass', id('01p', 2), 'InvoiceSelector', 'CustomMetadata', RECORD, 'Billing_Rule.Default'),
      // Not a record of the fixture project, and a name that is the record alone under the type of all records.
      dependency('ApexClass', id('01p', 1), 'InvoiceService', 'CustomMetadata', id('m00', 2), 'Billing_Rule.Takeover'),
      dependency('ApexTrigger', id('01q', 1), 'InvoiceTrigger', 'CustomMetadata', RECORD, 'Default'),
    ];
    tooling(org);
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(output).toContain('Pairs the Dependency API reports that the answer key does not hold: 3.');
    expect(output).toContain('- ApexClass:invoiceservice -> CustomMetadata:billing_rule.default\n');
    expect(output).toContain('- ApexClass:invoiceselector -> CustomMetadata:billing_rule.default\n');
    // One record of the project has that name, so the pair is found, and marked as found by a name.
    expect(output).toContain('- ApexTrigger:invoicetrigger -> CustomMetadata:billing_rule.default  (by name)');
    expect(output).toContain(
      'The rows with a component that is not of the fixture project, by type: ApexClass to CustomMetadata 1',
    );
    expectNothingForeign(output);
  });

  it('says that the answer is not whole when the org refuses the name of the object of a field', async () => {
    const asked = tooling(withCustomMetadata(), {
      fault: (soql) =>
        soql.includes('EntityDefinition.QualifiedApiName FROM CustomField') ? 'INVALID_FIELD' : undefined,
    });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // First without the prefix of a package, then without the name of the object.
    expect(asked.filter((soql) => soql.endsWith('FROM CustomField'))).toEqual([
      'SELECT Id, DeveloperName, NamespacePrefix, TableEnumOrId, EntityDefinition.QualifiedApiName FROM CustomField',
      'SELECT Id, DeveloperName, TableEnumOrId, EntityDefinition.QualifiedApiName FROM CustomField',
      'SELECT Id, DeveloperName, NamespacePrefix, TableEnumOrId FROM CustomField',
    ]);
    expect(output).toContain(
      'CustomField 9 without the name of the object (INVALID_FIELD), ValidationRule 2, ApexClass 4, ApexTrigger 1, FlowDefinition 0, Flow 0.',
    );
    // The rules name the one object they sit on.
    expect(output).toContain(
      'Custom objects: 5. A field or a rule of the object gave the name of 1. The names of the other 4 are built with the ending __c, which is a guess: a custom metadata type ends in __mdt. A pair that rests on such a name is marked "by name".\n',
    );
    // The field of the custom metadata type is then a field of an object the fixture project does not hold.
    expect(output).toContain(
      '- missing   ValidationRule:invoice__c.large_amount_needs_permission -> CustomField:billing_rule__mdt.max_amount__c  (formula)',
    );
    expect(output).toContain(
      '- reported  ValidationRule:invoice__c.locked_when_paid -> CustomField:invoice__c.status__c',
    );
    // A field of an object whose name is built is found, and not counted as reported.
    expect(output).toContain('- ApexClass:invoiceservice -> CustomField:invoice_line__c.status__c  (by name)');
    expect(output.split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(output);
  });

  it('reads without what the org refuses, and stops at a failure that is not about a field', async () => {
    // The rules cannot be asked for with the name of their object. The fields still name the objects.
    const rules = tooling(withCustomMetadata(), {
      fault: (soql) =>
        soql.includes('EntityDefinition.QualifiedApiName FROM ValidationRule') ? 'INVALID_FIELD' : undefined,
    });
    const first = collected();
    await probeOrg(first.log, { env: environment() });
    expect(rules.filter((soql) => soql.endsWith('FROM ValidationRule'))).toHaveLength(3);
    expect(first.text()).toContain('ValidationRule 2 without the name of the object (INVALID_FIELD), ApexClass 4');
    expect(first.text()).toContain('Custom objects: 5. A field or a rule of the object gave the name of 5.\n');
    expect(first.text()).toContain(
      '- reported  ValidationRule:invoice__c.large_amount_needs_permission -> CustomField:billing_rule__mdt.max_amount__c  (formula)',
    );
    expect(first.text().split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(first.text());

    // The fields can be asked for with neither of the two.
    const fields = tooling(withCustomMetadata(), {
      fault: (soql) =>
        /(NamespacePrefix|EntityDefinition\.).* FROM CustomField$/.test(soql) ? 'MALFORMED_QUERY' : undefined,
    });
    const second = collected();
    await probeOrg(second.log, { env: environment() });
    expect(fields.filter((soql) => soql.endsWith('FROM CustomField'))).toHaveLength(4);
    expect(second.text()).toContain(
      'CustomField 9 without NamespacePrefix and the name of the object (MALFORMED_QUERY), ValidationRule 2',
    );
    expectNothingForeign(second.text());

    // A failure that asking for less does not answer: one request, and the rows are missing.
    const down = tooling(withCustomMetadata(), {
      fault: (soql) => (soql.endsWith('FROM CustomField') ? 'REQUEST_TIMEOUT' : undefined),
    });
    const third = collected();
    await probeOrg(third.log, { env: environment() });
    expect(down.filter((soql) => soql.endsWith('FROM CustomField'))).toHaveLength(1);
    expect(third.text()).toContain('CustomField failed (REQUEST_TIMEOUT), ValidationRule 2');
    expect(third.text().split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(third.text());
  });

  it('keeps the name it builds for an object when the name the org gives does not fit', async () => {
    const run = async (name: string, also?: string): Promise<string> => {
      const org = withCustomMetadata();
      for (const row of org['CustomField'] ?? []) {
        if (row['DeveloperName'] === 'Max_Amount') row['EntityDefinition'] = object(name);
      }
      if (also !== undefined) org['CustomField']?.push(field(12, 'Min_Amount', RULE_TYPE, also));
      tooling(org);
      const { log, text } = collected();
      await probeOrg(log, { env: environment() });
      expectNothingForeign(text());
      return text();
    };
    const pair =
      'ValidationRule:invoice__c.large_amount_needs_permission -> CustomField:billing_rule__mdt.max_amount__c  (formula)';
    const unfit =
      'Custom objects: 5. A field or a rule of the object gave the name of 4. The name of the other one is built with the ending __c, which is a guess: a custom metadata type ends in __mdt. A pair that rests on such a name is marked "by name". For 1 of them the org gave a name that does not fit the object, or more than one name.\n';

    // The name of another object, a name that goes on after the developer name, one with two endings, one
    // without the two underscores, and two fields that name the object differently.
    for (const name of ['Invoice__c', 'Billing_RuleX__mdt', 'Billing_Rule__mdt__x', 'Billing_Rule_mdt']) {
      const output = await run(name);
      expect(output).toContain(unfit);
      expect(output).toContain(`- missing   ${pair}`);
      // The type is then named with the ending of a custom object, which the fixture project does not hold. So
      // no row is about the type: the key names it, as what a record is of, and Salesforce is not seen to.
      expect(output).toContain(
        '- missing   CustomMetadata:billing_rule.default -> CustomObject:billing_rule__mdt  (record-of)',
      );
      expect(output).not.toMatch(/^- (?!missing ).*CustomObject:billing_rule__mdt/m);
    }
    const differing = await run('Billing_Rule__mdt', 'Billing_Rule__c');
    expect(differing).toContain(unfit);
    expect(differing).toContain(`- missing   ${pair}`);
    // The same name twice is one name, in whatever case.
    const twice = await run('Billing_Rule__mdt', 'Billing_Rule__mdt');
    expect(twice).toContain('Custom objects: 5. A field or a rule of the object gave the name of 5.\n');
    expect(twice).toContain(`- reported  ${pair}`);
  });

  it('marks a pair that only the name of a field gives, and does not count it as reported', async () => {
    tooling(tables(), { faults: { CustomField: 'INVALID_TYPE' } });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(output).toContain('CustomField failed (INVALID_TYPE)');
    // Without the object of a field, the row could be about a field of that name of any object.
    expect(output).toContain(
      'The Dependency API reports 2 of them. 2 more are matched by a name alone: the name of a component of a type this step reads no ids for, such as an email template, a part of the workflow rules of an object, a record type or a field set, or the name of a field or of a rule whose object the org did not give, or of a custom object whose ending it did not give. They are marked "by name" and not counted as reported.',
    );
    expect(output).toContain('- by name   ApexClass:invoiceservice -> CustomField:invoice__c.amount__c  (field, soql)');
    expect(output).toContain('- reported  ApexTrigger:invoicetrigger -> CustomObject:invoice__c  (declaration)');
    expect(output).toMatch(/^ApexClass +CustomField +\d+ +0$/m);
    expect(output).toContain('- ApexClass:invoiceservice -> CustomField:invoice__c.unused_field__c  (by name)');
    expect(output.split('\n').at(-1)).toMatch(/^::warning::What the Dependency API gave is not whole: /);
    expectNothingForeign(output);
  });

  it('stops asking for types the limit hides after a number of rounds, and says that rows are missing', async () => {
    // Seven types the tool does not know, each at the limit: every answer shows one more.
    const org = tables();
    org['MetadataComponentDependency'] = Array.from({ length: 7 }, (_, kind) =>
      many(2000, `Kind${String(kind + 1)}`, 'CustomField', id('00N', 9), 'Takeover_Date'),
    ).flat();
    const asked = tooling(org);
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed ? log.lines : []).toEqual([]);
    // Six types are asked for by name, each with a pair of types at the limit. The seventh is seen in the sixth
    // answer for every other type, which is at the limit as well and is counted: no such answer is asked for
    // after it. The seventh type is asked for by name all the same, and has a pair of types at the limit too.
    expect(output).toContain(
      'Different rows in all: 14000. 8 queries were cut off or failed, so rows are missing, or may be.',
    );
    expect(asked.some((soql) => soql.includes("MetadataComponentType = 'Kind6'"))).toBe(true);
    expect(asked.some((soql) => soql.includes("MetadataComponentType = 'Kind7'"))).toBe(true);
    expect(asked.filter((soql) => /(?<!Ref)MetadataComponentType NOT IN/.test(soql))).toHaveLength(6);
    expectNothingForeign(output);
  });

  it('fails with the codes of Salesforce when the org answers neither', async () => {
    tooling(tables(), {
      faults: { MetadataComponentDependency: 'INVALID_TYPE', 'ApexClass.SymbolTable': 'INSUFFICIENT_ACCESS' },
    });
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    const output = text();
    expect(log.failed).toBe(true);
    expect(output).toContain('No query of the Dependency API was answered (INVALID_TYPE).');
    expect(output).toContain('The classes could not be read with their symbol tables (INSUFFICIENT_ACCESS).');
    expect(output.split('\n').at(-1)).toBe(
      '::error::The org did not answer either of the two. The codes above say why.',
    );
    expectNothingForeign(output);
  });

  it('fails with the code of the login when the org cannot be logged in to', async () => {
    mock.key = null;
    const { log, text } = collected();
    await probeOrg(log, { env: environment() });
    expect(log.failed).toBe(true);
    expect(text()).toMatch(/^::error::The test org was not asked, because the login to it failed: LOGIN_FAILED/);
    expectNoSecret(text());
  });
});

// Each test starts one or two Node.js processes that load the Salesforce library, and the first takes a snapshot of the
// mock org from the fixture project. It took 12 to 14 seconds on most runners of CI, and twice more than 20 on a macOS
// runner, on main and on a pull request, so it has the limit Windows has.
describe('a tool of the live-org workflow as a program', { timeout: 60_000 }, () => {
  /** Starts a tool from source, as the workflow does. It must not block this process, which is where the mock org answers. */
  const run = (
    tool: string,
    env: Record<string, string | undefined>,
    ...args: string[]
  ): Promise<{ stdout: string; stderr: string; code: number | null }> =>
    new Promise((resolve) => {
      const script = fileURLToPath(new URL(`./live/${tool}`, import.meta.url));
      const child = spawn(process.execPath, ['--no-warnings', script, ...args], { env });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      child.on('close', (code) => {
        resolve({ stdout, stderr, code });
      });
    });

  it('deploys and reads from source, prints nothing but its own lines, and ends with 0', async () => {
    const home = dirs.next();
    const env = { ...environment(), HOME: home, USERPROFILE: home };
    const deployed = await run('deploy-fixture.ts', env);
    expect(deployed.stderr).toBe('');
    expect(deployed.stdout).toContain('The fixture project is in the test org. No Apex test was run.\n');
    expect(deployed.code).toBe(0);
    expectNoSecret(deployed.stdout);

    const read = await run('read-org.ts', env);
    expect(read.stderr).toBe('');
    expect(read.stdout).toContain('The snapshot of the test org is complete.');
    expect(read.code).toBe(0);
    expectNoSecret(read.stdout);
  });

  it('deploys the draft of one flow when it is started with "draft", and nothing with another argument', async () => {
    const home = dirs.next();
    const env = { ...environment(), HOME: home, USERPROFILE: home };
    const draft = await run('deploy-fixture.ts', env, 'draft');
    expect(draft.stderr).toBe('');
    expect(draft.stdout).toContain('The deploy of a draft of the flow Invoice_Recalculate ended as Succeeded');
    expect(draft.stdout).not.toContain('The fixture project is in the test org.');
    expect(draft.code).toBe(0);
    expect(metadata.deploys.map((deploy) => deploy.files)).toEqual([['flows/Invoice_Recalculate.flow', 'package.xml']]);
    expectNoSecret(draft.stdout);

    const said = '::error::The tool that deploys takes no argument, or the one argument "draft". Nothing was sent.\n';
    expect(await run('deploy-fixture.ts', env, 'drafts')).toEqual({ code: 1, stderr: '', stdout: said });
    expect(await run('deploy-fixture.ts', env, 'draft', 'draft')).toEqual({ code: 1, stderr: '', stdout: said });
    expect(metadata.deploys).toHaveLength(1);
  });

  it('asks the org about references from source, prints nothing but its own lines, and ends with 0', async () => {
    const home = dirs.next();
    // An org that has no row of either kind.
    mock.intercept = (request) =>
      request.path.includes('/tooling/query')
        ? { status: 200, body: JSON.stringify({ size: 0, totalSize: 0, done: true, records: [] }) }
        : undefined;
    const probed = await run('probe-org.ts', { ...environment(), HOME: home, USERPROFILE: home });
    expect(probed.stderr).toBe('');
    // With no row, the reader asks for every row, for each of the 17 types it knows to refer, and for the rest.
    expect(probed.stdout).toContain('The reader of the engine sent 19 requests.\n');
    expect(probed.stdout).toContain(
      'Different rows in all: 0. No query was cut off or failed, and no answer shows that a row is missing.\n',
    );
    expect(probed.stdout).toContain(
      'The answer key holds 643 pairs of a component and a component it refers to. The Dependency API reports 0 of them.\n',
    );
    expect(probed.stdout).toContain('Classes of the fixture project: 36. Found: 0. With a symbol table: 0.\n');
    expect(probed.code).toBe(0);
    expectNoSecret(probed.stdout);
  });

  it('lets only the lines of the log of the tool out, whatever else is written or thrown', async () => {
    const noisy = fileURLToPath(new URL('./helpers/noisy-tool.ts', import.meta.url));
    const start = (...args: string[]): Promise<{ stdout: string; stderr: string; code: number | null }> =>
      new Promise((resolve) => {
        // Without --no-warnings, to see that a warning of Node.js itself does not come out either.
        const child = spawn(process.execPath, [noisy, ...args], { env: process.env });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
        child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
        child.on('close', (code) => {
          resolve({ stdout, stderr, code });
        });
      });
    // The tool writes to both streams and to their file descriptors, starts a process that writes, and warns.
    const own = 'A line of the tool itself.\nTwo lines ::error::in one.\n';
    expect(await start('the-secret-of-the-org', 'quiet')).toEqual({ code: 0, stderr: '', stdout: own });
    expect(await start('the-secret-of-the-org')).toEqual({
      code: 1,
      stderr: '',
      stdout: `${own}::error::The step ended with an error that was not handled (RangeError). Its message is not shown here.\n`,
    });
    expect(await start('the-secret-of-the-org', 'reject')).toEqual({
      code: 1,
      stderr: '',
      stdout: `${own}::error::The step ended with a failure that was not handled (TypeError). Its message is not shown here.\n`,
    });
    // A tool that ends without a word, as one that is killed does, is still reported as failed.
    expect(await start('the-secret-of-the-org', 'wait')).toEqual({
      code: 1,
      stderr: '',
      stdout: `${own}::error::The step ended with the exit code 3 and said nothing about it.\n`,
    });
  });

  it('validates nothing when the tool that validates is started with an argument or without secrets', async () => {
    const home = dirs.next();
    const env = { ...environment(), HOME: home, USERPROFILE: home };
    expect(await run('validate-changes.ts', env, 'delete-schema')).toEqual({
      code: 1,
      stderr: '',
      stdout: '::error::The tool that validates takes no argument. Nothing was sent.\n',
    });
    const missing = await run('validate-changes.ts', { ...env, ORGLENS_JWT_TEST_ORG_KEY: '' });
    expect(missing.code).toBe(1);
    expect(missing.stderr).toBe('');
    expect(missing.stdout.split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');
    expect(metadata.deploys).toEqual([]);
    expect(mock.requests).toEqual([]);
  });

  it('measures nothing when the tool that measures access is started with an argument or without secrets', async () => {
    const home = dirs.next();
    const env = { ...environment(), HOME: home, USERPROFILE: home };
    expect(await run('measure-access.ts', env, 'Profile')).toEqual({
      code: 1,
      stderr: '',
      stdout: '::error::The tool that measures access takes no argument. Nothing was asked.\n',
    });
    const missing = await run('measure-access.ts', { ...env, ORGLENS_JWT_TEST_ORG_KEY: '' });
    expect(missing.code).toBe(1);
    expect(missing.stderr).toBe('');
    expect(missing.stdout.split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');
    expect(metadata.retrieves).toEqual([]);
    expect(mock.requests).toEqual([]);
  });

  it('sends nothing when the tool that measures the dates of change is started with an argument or without secrets', async () => {
    const home = dirs.next();
    const env = { ...environment(), HOME: home, USERPROFILE: home };
    expect(await run('measure-dates.ts', env, 'ApexClass')).toEqual({
      code: 1,
      stderr: '',
      stdout: '::error::The tool that measures the dates of change takes no argument. Nothing was sent.\n',
    });
    const missing = await run('measure-dates.ts', { ...env, ORGLENS_JWT_TEST_ORG_KEY: '' });
    expect(missing.code).toBe(1);
    expect(missing.stderr).toBe('');
    expect(missing.stdout.split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');
    expect(metadata.deploys).toEqual([]);
    expect(mock.requests).toEqual([]);
  });

  it('ends with 1 and an error of its own when the step fails', async () => {
    const home = dirs.next();
    const failed = await run('read-org.ts', {
      ...environment(),
      HOME: home,
      USERPROFILE: home,
      ORGLENS_JWT_TEST_ORG_KEY: '',
    });
    expect(failed.code).toBe(1);
    expect(failed.stderr).toBe('');
    expect(failed.stdout.split('\n')[0]).toBe('::error::The test org was not logged in to: secrets are missing.');

    mock.key = null;
    const refused = await run('deploy-fixture.ts', { ...environment(), HOME: home, USERPROFILE: home });
    expect(refused.code).toBe(1);
    expect(refused.stderr).toBe('');
    expect(refused.stdout).toBe(
      '::error::The fixture project was not deployed, because the login to the test org failed: LOGIN_FAILED (JWT_REJECTED).\nThe message is not shown here. docs/cli.md lists the codes.\n',
    );
  });
});
