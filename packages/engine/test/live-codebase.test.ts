/**
 * The step "codebases" of the live-org workflow (`test/live/deploy-codebase.ts`, decision record 0182): a codebase
 * deployed to a scratch org of its own, the snapshot of that org cross-checked, and the org deleted, also after a
 * failure. The Dev Hub and the scratch org are two mock orgs on this machine, and the creation and the deletion of a
 * scratch org are stand-ins: what the Salesforce library sends to a Dev Hub for them is not what a test can hold.
 * The fixture project stands in for the codebase, in a Git repository of the test.
 */
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DependencyCut, DependencyQuery, DependencyRow } from '../src/sources/dependency-api.ts';
import type { OrgSession } from '../src/sources/org.ts';
import type { ListedId } from '../src/store/dependencies.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { seedCliLogin } from './helpers/cli-logins.ts';
import { fixtureDependencyRows } from './helpers/fixture-dependencies.ts';
import { createRepo } from './helpers/git-repo.ts';
import { dependencyRow, mockDependencies } from './helpers/mock-dependencies.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import {
  CODEBASES,
  codebaseNames,
  codebaseOf,
  codebaseProject,
  crossCheckCodebase,
  cutLines,
  doubtLines,
  notAsWrittenLines,
  type Codebase,
} from './live/deploy-codebase.ts';
import { publicLog, type PublicLog } from './live/public-log.ts';
import { createScratchOrg, removeScratchOrg, signupCode, type ScratchOrgs } from './live/scratch-org.ts';
import { definitionLine, projectWords } from './live/scratch-project.ts';

const HUB_ID = '00Dxx0000000002EAA';
const SCRATCH_ID = '00Dxx0000000003EAA';
const HUB_USER = 'hub.user@orglens-hub.example';
const CLIENT_ID = '3MVG9clientidofthedevhub';
/** The user the stand-in signs a scratch org up with, as the Dev Hub names one. */
const SCRATCH_USER = 'test-scratch@orglens-scratch.example';
const SCRATCH_SESSION = 'scratch-org-session';
/** The definition of a scratch org that the codebase of these tests holds. */
const DEFINITION = {
  orgName: 'Hearth',
  edition: 'Developer',
  features: ['PlatformCache'],
  settings: { lightningExperienceSettings: { enableS1DesktopEnabled: true } },
};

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
  scratch.dependencies = mockDependencies(fixtureDependencyRows(metadata));
});
afterEach(() => {
  for (const org of [hub, scratch]) {
    org.requests.length = 0;
    org.sessions.clear();
    org.intercept = null;
  }
  dirs.cleanUp();
});

/** The fixture project as a codebase: a Git repository at a commit, with a definition of a scratch org. */
function codebase(): Codebase {
  const folder = dirs.next();
  cpSync(join(FIXTURES_DIR, 'billing-sfdx'), folder, { recursive: true });
  const repo = createRepo(folder);
  repo.write('config/project-scratch-def.json', JSON.stringify(DEFINITION, null, 2));
  return { name: 'billing-sfdx', folder, commit: repo.commit(), paths: ['force-app'] };
}

/** The variables the workflow gives the step, for the mock Dev Hub. */
const environment = (): Record<string, string | undefined> => ({
  ...process.env,
  ORGLENS_JWT_DEV_HUB_LOGIN_URL: hub.url,
  ORGLENS_JWT_DEV_HUB_USERNAME: HUB_USER,
  ORGLENS_JWT_DEV_HUB_CLIENT_ID: CLIENT_ID,
  ORGLENS_JWT_DEV_HUB_KEY: pair.privateKey,
});

/** What must never stand in the output of the step. */
const secrets = (): string[] => [
  hub.url,
  scratch.url,
  '127.0.0.1',
  HUB_USER,
  'orglens-hub.example',
  SCRATCH_USER,
  'orglens-scratch.example',
  CLIENT_ID,
  HUB_ID,
  HUB_ID.slice(0, 15),
  SCRATCH_ID,
  SCRATCH_ID.slice(0, 15),
  SCRATCH_SESSION,
  'session-',
  'PRIVATE KEY',
];

const collected = (): { log: PublicLog; text: () => string } => {
  const log = publicLog(() => undefined);
  return { log, text: () => log.lines.join('\n') };
};

/** What the stand-ins of the Dev Hub were asked, and what they did. */
interface Asked {
  readonly created: { definition: unknown; apiVersion: string | null; hub: string }[];
  readonly removed: { username: string; hub: string }[];
  /** The session of the Dev Hub each was asked with, in the order they were asked. */
  readonly sessions: string[];
}

/**
 * Stand-ins for the Dev Hub: the creation signs a user up, reports stages, and leaves a login of the Salesforce CLI
 * for the mock scratch org in the home folder the step works in, as the library does. `failCreate` fails it before or
 * after the user is named, and `failRemove` fails the deletion.
 */
function standIns(
  options: {
    failCreate?: 'before' | 'after';
    failRemove?: boolean;
    removed?: 'deleted' | 'none';
    /** The key of the Dev Hub stops working once the org is created. */
    keyRevoked?: boolean;
  } = {},
): { orgs: ScratchOrgs; asked: Asked } {
  const asked: Asked = { created: [], removed: [], sessions: [] };
  const orgs: ScratchOrgs = {
    create: async (session: OrgSession, definition, apiVersion, signedUp, stage) => {
      asked.created.push({ definition, apiVersion, hub: session.orgId });
      asked.sessions.push(session.connection.accessToken ?? '');
      stage('prepare request');
      stage('send request');
      if (options.failCreate === 'before') throw Object.assign(new Error('refused'), { name: 'SignupRefused' });
      stage('wait for org');
      signedUp(SCRATCH_USER);
      stage('wait for org');
      stage('a stage of another form');
      if (options.failCreate === 'after') {
        throw Object.assign(new Error(`Signup of ${SCRATCH_USER} failed.`), {
          name: 'RemoteOrgSignupFailed',
          actions: [
            'See https://developer.salesforce.com/docs/atlas.en-us.sfdx_dev.meta/sfdx_dev/sfdx_dev_scratch_orgs_error_codes.htm for information on error code C-1016.',
          ],
        });
      }
      scratch.sessions.add(SCRATCH_SESSION);
      await seedCliLogin({
        username: SCRATCH_USER,
        orgId: SCRATCH_ID,
        instanceUrl: scratch.url,
        accessToken: SCRATCH_SESSION,
      });
      stage('authenticate');
      stage('done');
      if (options.keyRevoked === true) hub.key = null;
      return SCRATCH_USER;
    },
    remove: (session, username) => {
      asked.removed.push({ username, hub: session.orgId });
      asked.sessions.push(session.connection.accessToken ?? '');
      if (options.failRemove === true) return Promise.reject(new Error('not deleted'));
      return Promise.resolve(options.removed ?? 'deleted');
    },
  };
  return { orgs, asked };
}

const stepOptions = (orgs: ScratchOrgs, of: Codebase = codebase()) => ({
  env: environment(),
  tmp: dirs.next(),
  pollMs: 5,
  codebase: of,
  scratchOrgs: orgs,
});

const timeless = (text: string): string =>
  text.replace(/After \d+\.\d s/g, 'After N s').replace(/after \d+ seconds/g, 'after N seconds');

function expectNoSecret(output: string): void {
  for (const secret of secrets()) expect(output).not.toContain(secret);
}

describe('the codebases the step deploys', () => {
  it('are apex-recipes and nebula-logger, at the commit and from the folders fixtures/corpora.toml pins', () => {
    expect(CODEBASES).toEqual(['apex-recipes', 'nebula-logger']);
    const recipes = codebaseOf('apex-recipes');
    expect(recipes?.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(recipes?.paths).toEqual(['force-app']);
    expect(recipes?.folder.replace(/\\/g, '/')).toMatch(/\/\.corpora\/apex-recipes$/);
    expect(codebaseOf('nebula-logger')?.paths).toEqual(['nebula-logger/core']);
    // Another codebase of the list is never deployed.
    expect(codebaseOf('npsp')).toBeUndefined();
    expect(codebaseOf('billing-sfdx')).toBeUndefined();
  });

  it('takes the definition the package folder it deploys names, else the one of a new project', () => {
    const folder = dirs.next();
    const write = (path: string, content: unknown): void => {
      cpSync(writeTemp(content), join(folder, path), { recursive: true });
    };
    const writeTemp = (content: unknown): string => {
      const file = join(dirs.next(), 'file.json');
      writeFileSync(file, JSON.stringify(content));
      return file;
    };
    write('config/project-scratch-def.json', { edition: 'Developer', features: 'A;B' });
    write('config/core-def.json', { edition: 'Enterprise', hasSampleData: true, settings: { a: {}, b: {} } });
    const project = (packageDirectories: unknown[]): void => {
      write('sfdx-project.json', { sourceApiVersion: '66.0', packageDirectories });
    };
    const of = (paths: string[]) => codebaseProject({ name: 'made-up', folder, commit: '', paths });

    project([
      { path: './core', definitionFile: './config/core-def.json' },
      { path: 'plugin', definitionFile: 'config/elsewhere.json' },
    ]);
    const core = of(['core/']);
    expect(core.definitionFile).toBe('config/core-def.json');
    expect(core.apiVersion).toBe('66.0');
    const { log } = collected();
    expect(definitionLine(log, core)).toBe(
      'The definition of its scratch org, config/core-def.json, asks for the edition Enterprise, 0 features and settings of 2 kinds, with the sample data of Salesforce.',
    );
    // A package folder without a definition of its own takes the file a new project of the Salesforce CLI holds.
    project([{ path: 'force-app' }]);
    const plain = of(['force-app']);
    expect(plain.definitionFile).toBe('config/project-scratch-def.json');
    expect(definitionLine(log, plain)).toBe(
      'The definition of its scratch org, config/project-scratch-def.json, asks for the edition Developer, 2 features and settings of 0 kinds.',
    );
    // A definition outside the folder of the codebase is never read.
    project([{ path: 'core', definitionFile: '../outside.json' }]);
    expect(() => of(['core'])).toThrow(/outside the folder/);
  });

  it('names a component only where every word of its name stands in the files of the codebase', () => {
    const { log } = collected();
    log.forbid(HUB_USER, 'https://hearth.my.salesforce.com');
    const named = codebaseNames(log, new Set(['invoice__c', 'amount__c', 'account', 'hearth']), 'made-up');
    expect(named.project).toBe('the codebase made-up');
    expect(named.has('CustomField:invoice__c.amount__c')).toBe(true);
    expect(named.has('CustomObject:account')).toBe(true);
    // A word of the org that the codebase does not hold.
    expect(named.has('CustomField:account.shade__c')).toBe(false);
    // A word of a login is never named, also where the codebase holds it.
    expect(named.has('CustomObject:hearth')).toBe(false);
    expect(named.has('not a key')).toBe(false);
  });

  it('names what a partial reading of the Dependency API may miss, and nothing of a whole one', () => {
    const { log } = collected();
    const named = codebaseNames(log, new Set(['lamp', 'wick', 'lamp_flow']), 'made-up');
    const end = (type: string, id: string, name: string): DependencyRow['from'] => ({
      type,
      id,
      name,
      namespace: null,
    });
    const target = end('CustomObject', '01Ixx0000000001AAA', 'Lamp__c');
    const rows: DependencyRow[] = [
      { from: end('ApexClass', '01pxx0000000001AAA', 'Lamp'), to: target },
      { from: end('ApexClass', '01pxx0000000002AAA', 'Wick'), to: target },
      { from: end('Flow', '301xx0000000001AAA', 'Lamp_Flow'), to: target },
      { from: end('ApexPage', '066xx0000000001AAA', 'Lamp'), to: target },
      // A type whose name the log does not take is shown as such.
      { from: end('Odd-Type', '0zzxx0000000001AAA', 'Lamp'), to: target },
    ];
    const listed: ListedId[] = [
      { type: 'ApexClass', fullName: 'Lamp', id: '01pxx0000000001AAA' },
      { type: 'ApexClass', fullName: 'Wick', id: '01pxx0000000002AAA' },
      { type: 'ApexClass', fullName: 'Shade', id: '01pxx0000000003AAA' },
      { type: 'ApexClass', fullName: 'Glow', id: null },
      // An id of 15 characters, as the org lists some.
      { type: 'ApexPage', fullName: 'Wick', id: '066xx0000000002' },
      { type: 'Flow', fullName: 'Lamp_Flow', id: '301xx0000000001AAA' },
    ];
    // The org lists a flow with the id of its latest version; the reading asks for the others too.
    const flows = [
      { flow: 'Lamp_Flow', active: '301xx0000000002AAA', latest: '301xx0000000001AAA', others: ['301xx0000000003AAA'] },
    ];
    const scope = {
      // A component of a type read to its end can still be in doubt, as the page of Wick is.
      wholeTypes: ['ApexPage'],
      doubtful: [
        '01pxx0000000001',
        '01pxx0000000003',
        '01pxx0000000009',
        '066xx0000000002',
        '301xx0000000002',
        '301xx0000000003',
      ],
      unproven: ['Flow'],
    };
    expect(doubtLines(log, { state: 'partial', scope, cuts: [] }, rows, listed, flows, named)).toEqual([
      'Types not read to their end, with the rows read of each: ApexClass (2 rows), Flow (1 row), (a type that is not shown) (1 row). A type of which no row was read is not named here, and can lack rows too.',
      'Components whose rows may be missing, as an answer for them alone was cut off or failed: 5, of which 3 of the codebase made-up: ApexClass:lamp, ApexPage:wick, Flow:lamp_flow, and 2 not of it or not listed.',
      'Types whose rows of a component the org did not list may be missing: Flow.',
    ]);
    // Without the versions of the flow, its two ids are of no listed component.
    expect(doubtLines(log, { state: 'partial', scope, cuts: [] }, rows, listed, [], named)[1]).toBe(
      'Components whose rows may be missing, as an answer for them alone was cut off or failed: 6, of which 2 of the codebase made-up: ApexClass:lamp, ApexPage:wick, and 4 not of it or not listed.',
    );
    expect(doubtLines(log, { state: 'whole', scope, cuts: [] }, rows, listed, flows, named)).toEqual([]);
    expect(doubtLines(log, { state: 'partial', scope: null, cuts: null }, rows, listed, flows, named)).toEqual([
      'The snapshot keeps no account of which rows may be missing.',
    ]);
    // A partial reading that names nothing in doubt among the rows read: the doubt is in a type of which none was read.
    expect(
      doubtLines(
        log,
        {
          state: 'partial',
          scope: { wholeTypes: ['ApexClass', 'ApexPage', 'Flow', 'Odd-Type'], doubtful: [], unproven: [] },
          cuts: [],
        },
        rows,
        listed,
        flows,
        named,
      ),
    ).toEqual([
      'Every type of which a row was read was read to its end as a type. A type of which no row was read is not named here, and can lack rows too.',
    ]);
  });

  it('names at most 20 components of the codebase whose rows may be missing, in the order of their keys', () => {
    const { log } = collected();
    const names = Array.from({ length: 21 }, (_, index) => `Wick${String(21 - index)}`);
    const named = codebaseNames(log, new Set(names.map((name) => name.toLowerCase())), 'made-up');
    const listed: ListedId[] = names.map((fullName, index) => ({
      type: 'ApexClass',
      fullName,
      id: `01pxx00000001${String(index).padStart(2, '0')}AAA`,
    }));
    const scope = { wholeTypes: [], doubtful: listed.map(({ id }) => String(id).slice(0, 15)), unproven: [] };
    const [, line] = doubtLines(log, { state: 'partial', scope, cuts: [] }, [], listed, [], named);
    const keys = names.map((name) => `ApexClass:${name.toLowerCase()}`).sort();
    expect(line).toBe(
      `Components whose rows may be missing, as an answer for them alone was cut off or failed: 21, of which 21 of the codebase made-up: ${keys.slice(0, 20).join(', ')}, and more, and 0 not of it or not listed.`,
    );
  });

  it('says why each query was not taken as whole, by the types its condition names', () => {
    const { log } = collected();
    const query = (more: Partial<DependencyQuery> = {}): DependencyQuery => ({
      from: null,
      notFrom: 0,
      to: null,
      notTo: 0,
      components: 0,
      notComponents: 0,
      ...more,
    });
    const lacking: DependencyCut = {
      why: 'lacking',
      query: query({ from: 'ApexClass', to: 'CustomField' }),
      rows: 412,
      total: 412,
      lacking: 3,
      code: null,
    };
    const cuts: DependencyCut[] = [
      lacking,
      {
        why: 'near-limit',
        query: query({ from: 'ApexClass', components: 1 }),
        rows: 1000,
        total: 1200,
        lacking: 0,
        code: null,
      },
      {
        why: 'not-listed',
        query: query({ from: 'ApexClass', notTo: 4 }),
        rows: 1500,
        total: 0,
        lacking: 1,
        code: null,
      },
      { why: 'not-again', query: query({ from: 'Odd-Type' }), rows: 1, total: 0, lacking: 2, code: null },
      {
        why: 'unproven',
        query: query({ from: 'Flow', to: 'ApexClass' }),
        rows: 1800,
        total: 0,
        lacking: 0,
        code: null,
      },
      { why: 'failed', query: query({ notFrom: 12 }), rows: 0, total: 0, lacking: 0, code: 'QUERY_TIMEOUT' },
      {
        why: 'stopped',
        query: query({ from: 'Flow', notComponents: 250 }),
        rows: 0,
        total: 0,
        lacking: 0,
        code: 'not a code',
      },
      { why: 'lacking', query: query(), rows: 7, total: 7, lacking: 1, code: null },
    ];
    expect(cutLines(log, cuts)).toEqual([
      'Queries not taken as whole: 8.',
      '- another answer gave rows it lacks  from ApexClass to CustomField: 412 rows, said 412, lacks 3.',
      '- near the limit, with no smaller part asked  from ApexClass, 1 component by id: 1000 rows, said 1200.',
      '- near the limit, of a component the org did not list  from ApexClass to every type but 4: 1500 rows, lacks 1.',
      '- its rows did not come again per component  from (a type that is not shown): 1 row, lacks 2.',
      '- asked per component, for more than one query names  from Flow to ApexClass: 1800 rows.',
      '- failed  from every type but 12: 0 rows, code QUERY_TIMEOUT.',
      '- the reading stopped at it  from Flow, all but 250 components by id: 0 rows, code (a code that is not shown).',
      '- another answer gave rows it lacks  from every type: 7 rows, said 7, lacks 1.',
    ]);
    // A whole reading has none, and a snapshot from before decision record 0184 keeps none.
    expect(cutLines(log, [])).toEqual([]);
    expect(cutLines(log, null)).toEqual(['The snapshot keeps no account of why its queries were not taken as whole.']);
    // At most 40 are described.
    const many = cutLines(
      log,
      Array.from({ length: 41 }, () => lacking),
    );
    expect(many).toHaveLength(42);
    expect(many.at(-1)).toBe('And 1 more.');
    // The lines of a partial reading end with them.
    const scope = { wholeTypes: ['ApexClass'], doubtful: [], unproven: [] };
    const named = codebaseNames(log, new Set(['lamp']), 'made-up');
    expect(doubtLines(log, { state: 'partial', scope, cuts: cuts.slice(0, 1) }, [], [], [], named)).toEqual([
      'Every type of which a row was read was read to its end as a type. A type of which no row was read is not named here, and can lack rows too.',
      'Queries not taken as whole: 1.',
      '- another answer gave rows it lacks  from ApexClass to CustomField: 412 rows, said 412, lacks 3.',
    ]);
  });

  it('says how many rows the org filters by another type of target than it writes, per type', () => {
    const { log } = collected();
    expect(
      notAsWrittenLines(log, [
        { type: 'Profile', rows: 14 },
        { type: 'Odd-Type', rows: 2 },
        { type: 'User', rows: 36 },
      ]),
    ).toEqual([
      'Rows that a query gave although its condition left the type of their target out, as the org filters them by another type than it writes: 52 (Profile (14), (a type that is not shown) (2), User (36)). A query that names their type is not held against them.',
    ]);
    // A reading that met none says nothing, and a snapshot from before decision record 0185 keeps no count.
    expect(notAsWrittenLines(log, [])).toEqual([]);
    expect(notAsWrittenLines(log, null)).toEqual([
      'The snapshot keeps no count of the rows the org filters by another type of target than it writes.',
    ]);
  });
});

describe('deleting a scratch org through the Dev Hub', () => {
  /** A session of the Dev Hub whose connection answers the query and the delete as a test says. */
  const session = (records: { Id: string }[], success = true): { session: OrgSession; sent: string[] } => {
    const sent: string[] = [];
    const connection = {
      query: (soql: string) => {
        sent.push(soql);
        return Promise.resolve({ records, done: true, totalSize: records.length });
      },
      sobject: (type: string) => ({
        destroy: (id: string) => {
          sent.push(`delete ${type} ${id}`);
          return Promise.resolve({ id, success, errors: [] });
        },
      }),
    };
    return { session: { connection } as unknown as OrgSession, sent };
  };

  it('deletes the active scratch org of the user it was signed up with, as the Salesforce CLI does', async () => {
    const one = session([{ Id: '2ASxx0000000001AAA' }]);
    await expect(removeScratchOrg(one.session, SCRATCH_USER)).resolves.toBe('deleted');
    expect(one.sent).toEqual([
      `SELECT Id FROM ActiveScratchOrg WHERE SignupUsername = '${SCRATCH_USER}'`,
      'delete ActiveScratchOrg 2ASxx0000000001AAA',
    ]);
    const none = session([]);
    await expect(removeScratchOrg(none.session, SCRATCH_USER)).resolves.toBe('none');
    expect(none.sent).toHaveLength(1);
    const refused = session([{ Id: '2ASxx0000000001AAA' }], false);
    await expect(removeScratchOrg(refused.session, SCRATCH_USER)).rejects.toThrow(/did not delete/);
  });

  it('sends no query with a user whose name could break out of its quotes', async () => {
    const quoted = session([]);
    await expect(removeScratchOrg(quoted.session, "x' OR Id != '@example.com")).rejects.toThrow(/no form/);
    expect(quoted.sent).toEqual([]);
  });
});

describe('the step "codebases"', () => {
  it('deploys the codebase to a scratch org, cross-checks its snapshot and deletes it', async () => {
    const { orgs, asked } = standIns();
    const of = codebase();
    const homeBefore = homedir();
    const variables = [
      'HOME',
      'USERPROFILE',
      'SF_USE_GENERIC_UNIX_KEYCHAIN',
      'SF_SCRATCH_SIGNUP_CONNECTED_APP',
      'SF_SCRATCH_SIGNUP_CALLBACK_URL',
    ];
    const before = variables.map((name) => process.env[name]);
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs, of));
    expect(log.failed, text()).toBe(false);
    const lines = timeless(text()).split('\n');
    expect(lines.slice(0, 13)).toEqual([
      `The codebase billing-sfdx at the commit ${of.commit.slice(0, 12)}, from force-app: 177 components in 146 files of a zip file, API version 65.0.`,
      'The definition of its scratch org, config/project-scratch-def.json, asks for the edition Developer, 1 feature and settings of 1 kind.',
      'After N s: logged in to the Dev Hub, with API version 66.0.',
      'After N s: the library reports the stage "prepare request" of the creation of the scratch org.',
      'After N s: the library reports the stage "send request" of the creation of the scratch org.',
      'After N s: the library reports the stage "wait for org" of the creation of the scratch org.',
      'After N s: the library reports the stage "authenticate" of the creation of the scratch org.',
      'After N s: the library reports the stage "done" of the creation of the scratch org.',
      'After N s: the scratch org is created and logged in to, with API version 66.0.',
      'The deploy of the codebase billing-sfdx ended as Succeeded after N seconds.',
      'Components of the codebase billing-sfdx: 177. Salesforce counted 96, deployed 96 and found errors in 0.',
      'Of the components Salesforce accepted, 48 are new in the org, 48 were changed, and 0 were as they are.',
      'After N s: the codebase billing-sfdx is in the scratch org. No Apex test was run.',
    ]);
    expect(lines).toContain(
      'Components of the codebase billing-sfdx: 177. Listed by the scratch org: 177. Retrieved: 177.',
    );
    expect(lines.at(-1)).toBe('After N s: the scratch org is deleted.');
    expect(text()).toContain('missed 0.');
    expectNoSecret(text());

    // The Dev Hub was asked for one org, with the definition the codebase holds, and asked to delete that one.
    expect(asked.created).toEqual([{ definition: DEFINITION, apiVersion: '65.0', hub: HUB_ID }]);
    expect(asked.removed).toEqual([{ username: SCRATCH_USER, hub: HUB_ID }]);
    // The delete logs in to the Dev Hub again, as the session of the first login can have expired by then.
    expect(asked.sessions).toHaveLength(2);
    expect(asked.sessions[1]).not.toBe(asked.sessions[0]);
    // The codebase went to the scratch org as one deploy without tests, and nothing went to the Dev Hub.
    expect(metadata.deploys).toHaveLength(1);
    expect(metadata.deploys[0]?.options).toEqual({
      rollbackOnError: 'true',
      singlePackage: 'true',
      testLevel: 'NoTestRun',
    });
    expect(hub.requests.some((request) => request.path.startsWith('/services/Soap/m/'))).toBe(false);
    // The home folder of the step, with the login of the scratch org, is gone, and the process has its own again.
    expect(homedir()).toBe(homeBefore);
    expect(variables.map((name) => process.env[name])).toEqual(before);
  });

  it('deletes the scratch org also where the deploy fails, and names only what is of the codebase', async () => {
    metadata.deployProblems.push({
      type: 'ApexClass',
      fullName: 'InvoiceService',
      fileName: 'classes/InvoiceService.cls',
      line: 3,
      column: 5,
      problem: 'Variable does not exist: Invoice__c.Amount__c',
    });
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed).toBe(true);
    const lines = timeless(text()).split('\n');
    expect(lines).toContain('::error::The deploy of the codebase billing-sfdx ended as Failed after N seconds.');
    expect(lines).toContain('1. ApexClass InvoiceService, file classes/InvoiceService.cls, line 3, column 5');
    expect(lines).toContain('   Problem: Variable does not exist: Invoice__c.Amount__c');
    expect(lines.at(-1)).toBe('After N s: the scratch org is deleted.');
    expect(asked.removed).toEqual([{ username: SCRATCH_USER, hub: HUB_ID }]);
    expectNoSecret(text());
  });

  it('deletes the org the Dev Hub named where the creation fails after that, and shows the code of the signup', async () => {
    const { orgs, asked } = standIns({ failCreate: 'after' });
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed).toBe(true);
    const lines = timeless(text()).split('\n');
    expect(lines).toContain(
      '::error::the codebase billing-sfdx was not deployed, because the scratch org was not created: an error that is not one of OrgLens (RemoteOrgSignupFailed). Its message is not shown here.',
    );
    expect(lines).toContain('Code of the signup: C-1016');
    expect(lines.at(-1)).toBe('After N s: the scratch org is deleted.');
    expect(asked.removed).toEqual([{ username: SCRATCH_USER, hub: HUB_ID }]);
    expect(metadata.deploys).toHaveLength(0);
    expectNoSecret(text());
  });

  it('deletes nothing where the Dev Hub named no user, and says that such an org ends with its day', async () => {
    const { orgs, asked } = standIns({ failCreate: 'before' });
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text()).toContain('an error that is not one of OrgLens (SignupRefused)');
    expect(timeless(text()).split('\n').at(-1)).toBe(
      'The Dev Hub named no user of a scratch org, so nothing was deleted. An org it creates all the same ends after 1 day.',
    );
    expect(asked.removed).toEqual([]);
  });

  it('fails where the Dev Hub does not delete the org, and says when it ends', async () => {
    const { orgs } = standIns({ failRemove: true });
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed).toBe(true);
    const lines = text().split('\n');
    expect(lines).toContain(
      '::error::The scratch org was not deleted: an error that is not one of OrgLens (Error). Its message is not shown here.',
    );
    expect(lines.at(-1)).toBe(
      'It ends after 1 day. Until then it counts against the scratch orgs the Dev Hub may hold.',
    );
  });

  it('deletes the org with the first session of the Dev Hub where the login before the delete fails', async () => {
    const { orgs, asked } = standIns({ keyRevoked: true });
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed, text()).toBe(false);
    const lines = timeless(text()).split('\n');
    expect(lines.slice(-3)).toEqual([
      'The second login to the Dev Hub, for the delete, failed, so the first is used: LOGIN_FAILED (JWT_REJECTED).',
      'The message is not shown here. docs/cli.md lists the codes.',
      'After N s: the scratch org is deleted.',
    ]);
    expect(asked.sessions).toHaveLength(2);
    expect(asked.sessions[1]).toBe(asked.sessions[0]);
    expectNoSecret(text());
  });

  it('says so where the Dev Hub holds no active org of the user', async () => {
    const { orgs } = standIns({ removed: 'none' });
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(timeless(text()).split('\n').at(-1)).toBe(
      'After N s: the Dev Hub holds no active scratch org of the user it named, so nothing was deleted.',
    );
  });

  it('says that an org that was not created may still end with its day where the Dev Hub holds none', async () => {
    const { orgs } = standIns({ failCreate: 'after', removed: 'none' });
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(timeless(text()).split('\n').at(-1)).toBe(
      'After N s: the Dev Hub holds no active scratch org of the user it named, so nothing was deleted. An org that becomes active after all ends after 1 day.',
    );
  });

  it('stops waiting for a snapshot that takes too long, deletes the org, and prints nothing more of the snapshot', async () => {
    const { orgs, asked } = standIns();
    const options = { ...stepOptions(orgs), snapshotMs: 1 };
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', options);
    expect(log.failed).toBe(true);
    const lines = timeless(text()).split('\n');
    const late = lines.findIndex((line) =>
      /^::error::The snapshot of the scratch org did not end within \d+ minutes\. It was not waited for, so that the org is deleted before the step is stopped\.$/.test(
        line,
      ),
    );
    expect(late, text()).toBeGreaterThan(-1);
    // After that line only the delete is told, though the snapshot was waited for a little before its folder went.
    expect(lines.slice(late + 1)).toEqual(['After N s: the scratch org is deleted.']);
    expect(asked.removed).toHaveLength(1);
    expect(readdirSync(options.tmp)).toEqual([]);
  });

  it('gives the second login to the Dev Hub the key file of the library before it logs in', async () => {
    const { orgs, asked } = standIns();
    const { log } = collected();
    /** The key file of the home folder at each login with the key of the Dev Hub. */
    const keys: (string | null)[] = [];
    const file = (): string => join(homedir(), '.sfdx', 'key.json');
    hub.intercept = (request) => {
      if (request.path === '/services/oauth2/token')
        keys.push(existsSync(file()) ? readFileSync(file(), 'utf8') : null);
      return undefined;
    };
    let kept: string | undefined;
    const remove: ScratchOrgs['remove'] = (session, username) => {
      kept = readFileSync(file(), 'utf8');
      return orgs.remove(session, username);
    };
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions({ ...orgs, remove }));
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(keys).toEqual([null, kept]);
    // The second login worked: the delete was asked for with a session of its own.
    expect(asked.sessions[1]).not.toBe(asked.sessions[0]);
  });

  it('fails where the analysis missed a reference Salesforce reports, and names it as a pair of the codebase', async () => {
    // A row from a class to a field of the project that the class does not name.
    scratch.dependencies = mockDependencies([
      ...fixtureDependencyRows(metadata),
      dependencyRow(metadata, ['ApexClass', 'EmailNotifier'], ['CustomField', 'Invoice__c.Paid_Date__c']),
    ]);
    const { orgs, asked } = standIns();
    const { log, text } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', stepOptions(orgs));
    expect(log.failed).toBe(true);
    expect(text()).toContain('- missed  ApexClass:emailnotifier -> CustomField:invoice__c.paid_date__c');
    expect(text()).toContain(
      '::error::The analysis missed a reference that Salesforce reports. The lines above name it where it is of the codebase billing-sfdx.',
    );
    expect(asked.removed).toHaveLength(1);
  });

  it('sends nothing where the codebase is not at its commit, or the secrets of the Dev Hub are missing', async () => {
    const changed = codebase();
    writeFileSync(join(changed.folder, 'force-app/main/default/classes/InvoiceService.cls'), '// changed\n');
    const { orgs, asked } = standIns();
    const first = collected();
    await crossCheckCodebase(first.log, 'billing-sfdx', stepOptions(orgs, changed));
    expect(first.text().split('\n')).toEqual([
      '::error::the codebase billing-sfdx is not at the commit fixtures/corpora.toml pins, or a file of it was changed. Nothing was sent.',
      'node scripts/fetch-corpora.mjs billing-sfdx fetches it again.',
    ]);

    const second = collected();
    const env = environment();
    delete env['ORGLENS_JWT_DEV_HUB_KEY'];
    await crossCheckCodebase(second.log, 'billing-sfdx', { ...stepOptions(orgs), env });
    expect(second.log.failed).toBe(true);
    expect(second.text().split('\n').slice(2)).toEqual([
      '::error::The Dev Hub was not logged in to: secrets are missing.',
      'Not set in the environment "live-org": ORGLENS_DEV_HUB_JWT_KEY.',
      'docs/live-org-setup.md says how they are set.',
    ]);

    const third = collected();
    await crossCheckCodebase(third.log, 'npsp');
    expect(third.text()).toBe(
      '::error::The tool takes the name of one codebase, apex-recipes or nebula-logger. Nothing was sent.',
    );
    expect(asked.created).toEqual([]);
    expect(hub.requests).toEqual([]);
  });

  it('leaves no folder behind in the folder it works in', async () => {
    const { orgs } = standIns();
    const options = stepOptions(orgs);
    const { log } = collected();
    await crossCheckCodebase(log, 'billing-sfdx', options);
    expect(readdirSync(options.tmp)).toEqual([]);
    expect(existsSync(join(homedir(), '.sfdx', `${SCRATCH_USER}.json`))).toBe(false);
  });
});

describe('the words a codebase may be named by', () => {
  it('are those of its paths and of its files that are texts, not of an image or another file of bytes', () => {
    const folder = dirs.next();
    mkdirSync(join(folder, 'src'));
    writeFileSync(join(folder, 'src', 'readme.txt'), 'Alpha beta_2\n');
    writeFileSync(
      join(folder, 'src', 'logo.png'),
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]), Buffer.from(' gamma ')]),
    );
    writeFileSync(join(folder, 'src', 'empty.bin'), Buffer.from([0, 0x64, 0x65, 0x6c, 0x74, 0x61]));
    const words = projectWords({ folder, paths: ['src'] });
    expect([...words].sort()).toEqual(['alpha', 'beta_2', 'bin', 'empty', 'logo', 'png', 'readme', 'src', 'txt']);
  });
});

describe('the code of a failed signup', () => {
  it('is read from what the library advises, or from its message for a code it does not know, and nothing else', () => {
    const advised = Object.assign(new Error('Something about the user.'), {
      actions: ['Try again.', 'See the guide for information on error code C-1016.'],
    });
    expect(signupCode(advised)).toBe('C-1016');
    expect(signupCode(new Error('The request to create a scratch org failed with error code: SH-0001.'))).toBe(
      'SH-0001',
    );
    expect(
      signupCode(new Error('The request to create a scratch org failed with error code: C-1016. See more.')),
    ).toBeNull();
    expect(signupCode(new Error('Failed with error code C-1016.'))).toBeNull();
    expect(signupCode(Object.assign(new Error('x'), { actions: ['error code of the user name'] }))).toBeNull();
    expect(signupCode('error code C-1016.')).toBeNull();
  });
});

describe('creating a scratch org through the Salesforce library', () => {
  const EVENT = 'scratchOrgLifecycleEvent';
  /** A stand-in of the library: what it is asked, and a creation that reports stages and ends as the test says. */
  function library(fails: boolean) {
    const listeners = new Map<string, (event: unknown) => Promise<void>>();
    const asked: { authInfo: unknown[]; created: Record<string, unknown>[]; during: (string | undefined)[] } = {
      authInfo: [],
      created: [],
      during: [],
    };
    const hubOrg = { name: 'the hub org' };
    const core = {
      AuthInfo: {
        create: (options: unknown) => {
          asked.authInfo.push(options);
          return Promise.resolve({});
        },
      },
      Connection: { create: () => Promise.resolve({}) },
      Org: { create: () => Promise.resolve(hubOrg) },
      scratchOrgLifecycleEventName: EVENT,
      Lifecycle: {
        getInstance: () => ({
          on: (name: string, listener: (event: unknown) => Promise<void>) => listeners.set(name, listener),
          removeAllListeners: (name: string) => listeners.delete(name),
        }),
      },
      scratchOrgCreate: async (options: Record<string, unknown>) => {
        asked.created.push(options);
        asked.during.push(
          process.env['SF_SCRATCH_SIGNUP_CONNECTED_APP'],
          process.env['SF_SCRATCH_SIGNUP_CALLBACK_URL'],
        );
        const emit = listeners.get(EVENT);
        await emit?.({ stage: 'prepare request' });
        await emit?.({ stage: 'wait for org', scratchOrgInfo: { SignupUsername: SCRATCH_USER } });
        if (fails) throw new Error('The scratch org did not complete within 20 minutes');
        await emit?.({ stage: 'done', scratchOrgInfo: { SignupUsername: SCRATCH_USER } });
        return { username: SCRATCH_USER };
      },
    };
    return { core: core as unknown as Parameters<typeof createScratchOrg>[5], asked, listeners, hubOrg };
  }
  const hubSession = {
    connection: { accessToken: 'hub-access' },
    instanceUrl: 'https://hub.example',
    username: HUB_USER,
    orgId: HUB_ID,
    apiVersion: '66.0',
  } as unknown as OrgSession;

  it('asks for one day, no namespace and the definition, signs up through the app of Salesforce, and cleans up', async () => {
    const { core, asked, listeners, hubOrg } = library(false);
    const users: string[] = [];
    const stages: string[] = [];
    const before = [process.env['SF_SCRATCH_SIGNUP_CONNECTED_APP'], process.env['SF_SCRATCH_SIGNUP_CALLBACK_URL']];
    const user = await createScratchOrg(
      hubSession,
      DEFINITION,
      '65.0',
      (name) => users.push(name),
      (name) => stages.push(name),
      core,
    );
    expect(user).toBe(SCRATCH_USER);
    expect(users.every((name) => name === SCRATCH_USER)).toBe(true);
    expect(stages).toEqual(['prepare request', 'wait for org', 'done']);
    expect(asked.authInfo).toEqual([
      {
        accessTokenOptions: {
          accessToken: 'hub-access',
          instanceUrl: 'https://hub.example',
          loginUrl: 'https://hub.example',
          username: HUB_USER,
          orgId: HUB_ID,
          isDevHub: true,
          namespacePrefix: null,
          instanceApiVersion: '66.0',
          instanceApiVersionLastRetrieved: expect.any(String) as unknown,
        },
      },
    ]);
    const [options] = asked.created;
    expect({ ...options, wait: undefined }).toEqual({
      hubOrg,
      orgConfig: DEFINITION,
      durationDays: 1,
      nonamespace: true,
      noancestors: true,
      wait: undefined,
      apiversion: '65.0',
      tracksSource: false,
      setDefault: false,
    });
    expect(options?.['wait']).toEqual({ minutes: 20, milliseconds: 20 * 60_000 });
    expect(asked.during).toEqual(['PlatformCLI', 'http://localhost:1717/OauthRedirect']);
    expect([process.env['SF_SCRATCH_SIGNUP_CONNECTED_APP'], process.env['SF_SCRATCH_SIGNUP_CALLBACK_URL']]).toEqual(
      before,
    );
    expect(listeners.size).toBe(0);
  });

  it('names the user as soon as the library reports it, also where the creation fails after that', async () => {
    const { core, listeners } = library(true);
    const users: string[] = [];
    await expect(
      createScratchOrg(
        hubSession,
        DEFINITION,
        null,
        (name) => users.push(name),
        () => undefined,
        core,
      ),
    ).rejects.toThrow(/did not complete/);
    expect(users).toEqual([SCRATCH_USER]);
    expect(process.env['SF_SCRATCH_SIGNUP_CONNECTED_APP']).toBeUndefined();
    expect(listeners.size).toBe(0);
  });
});
