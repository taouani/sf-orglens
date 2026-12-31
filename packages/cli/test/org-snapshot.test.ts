/**
 * `orglens snapshot` of an org, against a mock org on this machine that
 * holds two Apex classes, and whose Dependency API reports one reference
 * between them. The tests of the engine cover what can go wrong in a
 * retrieve and what the cross-check finds. These cover what a person and a
 * script see of it.
 */
import { generateKeyPairSync } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { engineVersion } from '@sf-orglens/engine';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { orglens, orglensJson, tempDirs, type Run } from './helpers/run.ts';

const ORG_ID = '00Dxx0000000001EAA';

/** A key pair made for the test. No key is ever kept in the repository. */
const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const dirs = tempDirs();
let mock: MockOrg;

beforeAll(async () => {
  mock = await startMockOrg(pair.publicKey);
});
afterAll(async () => {
  await mock.close();
});
afterEach(() => {
  mock.paths.length = 0;
  mock.operations.length = 0;
  mock.withheld = [];
  mock.packaged = [];
  mock.unlisted = [];
  mock.extraFiles = {};
  mock.modifiedAt = {};
  mock.extraTypes = [];
  mock.extraListed = {};
  mock.listed.length = 0;
  mock.retrieveFault = null;
  mock.queries.length = 0;
  mock.objects = ['Account', 'Contact'];
  // The home folder of the test process is an empty folder of its own (tools/vitest-setup.js).
  rmSync(join(homedir(), '.sfdx'), { recursive: true, force: true });
  dirs.cleanUp();
});

/** A workspace that declares the mock org as `prod`, and the variables of a job that logs in to it with a key. */
function setUp(): { dir: string; env: Record<string, string> } {
  mock.classes = {
    Greeter: "public class Greeter {\n    public String greet() { return 'Hello'; }\n}\n",
    GreeterTest: '@IsTest\nprivate class GreeterTest {}\n',
  };
  // An email service, which the org does not list here, runs the class. The id of the class is the one the org lists it
  // with.
  mock.dependencies = [
    {
      MetadataComponentId: '091xx0000000001AAA',
      MetadataComponentName: 'GreeterBadge',
      MetadataComponentNamespace: null,
      MetadataComponentType: 'EmailServicesFunction',
      RefMetadataComponentId: '01pxx0000000000AAA',
      RefMetadataComponentName: 'Greeter',
      RefMetadataComponentNamespace: null,
      RefMetadataComponentType: 'ApexClass',
    },
  ];
  const dir = dirs.next();
  writeFileSync(join(dir, 'orglens.toml'), `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\n`);
  return {
    dir,
    env: {
      ORGLENS_JWT_PROD_LOGIN_URL: mock.url,
      ORGLENS_JWT_PROD_USERNAME: 'ci@example.com',
      ORGLENS_JWT_PROD_CLIENT_ID: 'client-id',
      ORGLENS_JWT_PROD_KEY: pair.privateKey,
    },
  };
}

const TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g;

/**
 * What the analysis says about the Apex classes: `Greeter` and its method are two components, `GreeterTest` one. They
 * use no type that gives a reference.
 */
const classesAnalysed = (components: number): string[] => [
  `Analysed by engine ${engineVersion()}: ${String(components)} components, 0 references.`,
  '',
  'ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ',
  'parser:xml         0           0           0             0                   0',
  'parser:formula     0           0           0             0                   0',
  'parser:flow        0           0           0             0                   0',
  `parser:apex        ${String(components)}           0           0             0                   0`,
  'parser:javascript  0           0           0             0                   0',
  'parser:markup      0           0           0             0                   0',
  '',
];

/**
 * What the cross-check says: the one row is from an email service, which is not analysed, so it is counted and not
 * compared.
 */
const CROSS_CHECKED = [
  'Cross-check: the Dependency API of Salesforce reports 1 row. No answer shows that a row is missing.',
  '1 row is from a component of a type whose rows this version does not compare: EmailServicesFunction 1.',
  'No row was compared.',
  '',
];

/** What the report says about the list of the objects of the org, which names two (decision record 0168). */
const OBJECTS_LISTED = ['Objects: the org listed 2 objects. It took less than a second.', ''];

/**
 * A snapshot with the time the list of the objects took as the tests expect it: the mock answers at once, and only a
 * slow machine makes it a second or more.
 */
async function snapshotRun(dir: string, args: readonly string[], env: Record<string, string>): Promise<Run> {
  const run = await orglens(dir, args, env);
  return { ...run, stdout: run.stdout.replace(/^(Objects: .*\.) It took .*$/m, '$1 It took less than a second.') };
}

describe('orglens snapshot of an org', () => {
  it('reads the org, says on the standard error stream how far it is, and reports what it stored', async () => {
    const { dir, env } = setUp();
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run).toEqual({
      code: 0,
      stderr: [
        'Logged in to the org of "prod". It is read with API version 66.0.',
        'Asking the org what it holds: 1 of 1 request answered.',
        'Snapshot #1: the org lists 2 components. They are retrieved in 1 chunk.',
        'Snapshot #1: 1 of 1 chunk is stored.',
        'Snapshot #1: every chunk is done. Asking the Dependency API of Salesforce which references it knows.',
        'Snapshot #1: its files are stored. Analysing them.',
        '',
      ].join('\n'),
      stdout: [
        'Snapshot #1 of "prod" is complete: 2 components in 4 files (456 bytes).',
        '',
        'TYPE       LISTED  RETRIEVED  ANALYSED',
        'ApexClass  2       2          3',
        '',
        ...classesAnalysed(3),
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    });
    // The Dependency API is asked for the one object that holds its rows, and for nothing else: the query for every
    // row, one for each of the 17 types that are known to refer and for the type of the email service, which the first
    // answer shows, and one for the rest (decision record 0069).
    expect(mock.queries).toHaveLength(20);
    expect(mock.queries[0]).toMatch(/^SELECT [A-Za-z, ]+ FROM MetadataComponentDependency$/);
    for (const query of mock.queries.slice(1)) {
      expect(query).toMatch(/^SELECT [A-Za-z, ]+ FROM MetadataComponentDependency WHERE MetadataComponentType /);
    }
    expect(new Set(mock.paths.filter((path) => path.includes('/query')))).toEqual(
      new Set(['/services/data/v66.0/tooling/query']),
    );
    expect(mock.operations).toEqual([
      'describeMetadata',
      'listMetadata',
      'retrieve',
      'checkRetrieveStatus',
      'checkRetrieveStatus',
    ]);

    const coverage = await orglens(dir, ['coverage', 'prod']);
    expect(coverage.stdout.replace(TIME, 'TIME').split('\n')[0]).toBe(
      'Snapshot #1 of "prod", taken TIME, is complete: 2 components in 4 files (456 bytes).',
    );
    const status = await orglens(dir, ['status']);
    expect(status.stdout).toMatch(/^SOURCE {2}KIND {2}SNAPSHOTS {2}LATEST SNAPSHOT +ANALYSED$/m);
    expect(status.stdout.replace(TIME, 'TIME')).toContain(
      `prod    org   1          #1 complete, finished TIME  by engine ${engineVersion()}\n`,
    );
  });

  it('writes one line of JSON that matches the schema, and nothing else, with --json', async () => {
    const { dir, env } = setUp();
    const json = await orglensJson(dir, ['snapshot', 'prod'], env);
    expect(json).toMatchObject({
      code: 0,
      command: 'snapshot',
      ok: true,
      data: {
        snapshot: {
          id: 1,
          source: 'prod',
          kind: 'org',
          status: 'complete',
          apiVersion: '66.0',
          commit: null,
          files: 4,
        },
        types: [{ type: 'ApexClass', listed: 2, retrieved: 2, analysed: 3, listing: 'ok', note: null, packaged: 0 }],
        analysis: { engineVersion: engineVersion(), components: 3, references: 0, complete: true },
        crossCheck: {
          state: 'whole',
          requests: 20,
          rows: 1,
          queriesCutOff: 0,
          queriesFailed: 0,
          code: null,
          comparison: {
            rows: 1,
            rowsNotAnalysed: 1,
            notAnalysed: [{ type: 'EmailServicesFunction', rows: 1 }],
            rowsNotMatched: 0,
            rowsNotHeld: 0,
            rowsCompared: 0,
            pairs: 0,
            agreed: 0,
            coveredByPart: 0,
            missed: [],
            notRead: [],
            onlyOrgLens: [],
            notReported: [],
          },
        },
        issues: [],
      },
    });
    // `coverage` shows the same report. Only `snapshot` says whether it took a snapshot, and of an org it always does.
    expect((await orglensJson(dir, ['coverage', 'prod'])).data).toEqual({
      ...(json.data as object),
      unchanged: undefined,
    });
    expect(await orglensJson(dir, ['status'])).toMatchObject({
      data: {
        sources: [
          {
            name: 'prod',
            snapshots: 1,
            latestSnapshot: { id: 1, analysis: { engineVersion: engineVersion() } },
            unfinishedSnapshot: null,
          },
        ],
      },
    });
    // The output of a job is read by others: it names neither the user nor the address of the org.
    for (const secret of ['ci@example.com', '127.0.0.1', 'the-session', 'client-id']) {
      expect(JSON.stringify(json)).not.toContain(secret);
    }
  });

  it('ends with 5 when the org did not hand out what it listed, and names it', async () => {
    const { dir, env } = setUp();
    mock.withheld = ['GreeterTest'];
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(5);
    expect(run.stdout).toBe(
      [
        'Snapshot #1 of "prod" is partial, something is missing: 1 component in 2 files (245 bytes).',
        '',
        'TYPE       LISTED  RETRIEVED  ANALYSED',
        'ApexClass  2       1          2',
        '',
        'SEVERITY  CODE               WHAT',
        "warning   RETRIEVE_MESSAGES  Salesforce made 1 remark about a retrieve. The first: Entity of type 'ApexClass' named 'GreeterTest' cannot be found",
        'error     NOT_RETRIEVED      1 component of the type ApexClass that the org listed did not come back. The first: GreeterTest',
        '',
        ...classesAnalysed(2),
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    );
  });

  it('ends with 0 when what is missing is of a managed package, and says that something is', async () => {
    const { dir, env } = setUp();
    // A class of a package that Salesforce does not hand out, as a protected component of a package (decision
    // record 0076).
    mock.packaged = ['GreeterTest'];
    mock.withheld = ['GreeterTest'];
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    const lines = run.stdout.split('\n');
    expect(lines[0]).toBe(
      'Snapshot #1 of "prod" is complete: 1 component in 2 files (245 bytes). Components of managed packages installed in the org are missing, and the warnings below say which.',
    );
    expect(lines.slice(2, 4)).toEqual([
      'TYPE       LISTED  OF PACKAGES  RETRIEVED  ANALYSED',
      'ApexClass  2       1            1          2',
    ]);
    expect(lines).toContain(
      'warning   NOT_RETRIEVED      1 component of the type ApexClass that the org listed as of a managed package installed in it did not come back. A component of a package does not make the snapshot partial: Salesforce does not hand out one that is protected. The first: GreeterTest',
    );
  });

  it('ends with 0 when what is missing is of a type outside the logic tier, and says that something is', async () => {
    const { dir, env } = setUp();
    // A file in the folder of custom tabs that is no custom tab.
    mock.extraFiles = { 'tabs/Thing.mystery': 'What is this?\n' };
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      [
        'Snapshot #1 of "prod" is complete for the logic tier: 2 components in 4 files (456 bytes). Something of other types is missing, and the warnings below say what.',
        '',
        'TYPE       LISTED  RETRIEVED  ANALYSED',
        'ApexClass  2       2          3',
        '',
        'SEVERITY  CODE            WHAT',
        'warning   RESOLVE_FAILED  tabs/Thing.mystery could not be read as metadata: The file belongs to no metadata type that is known. It is counted with the type CustomTab, which is outside the logic tier, and does not make the snapshot partial.',
        '',
        ...classesAnalysed(3),
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    );
    const coverage = await orglens(dir, ['coverage', 'prod'], env);
    expect(coverage.code).toBe(0);
    const LACKS =
      'is complete for the logic tier: 2 components in 4 files (456 bytes). Something of other types is missing, and the warnings below say what.';
    expect(coverage.stdout.split('\n')[0]?.replace(/taken \S+,/, 'taken TIME,')).toBe(
      `Snapshot #1 of "prod", taken TIME, ${LACKS}`,
    );
    const analysed = await orglens(dir, ['analyse', 'prod'], env);
    expect(analysed.code).toBe(0);
    expect(analysed.stdout.split('\n')[0]).toBe(
      `Snapshot #1 of "prod" was analysed from the files it holds. It ${LACKS}`,
    );
    const { data } = await orglensJson(dir, ['coverage', 'prod']);
    expect(data).toMatchObject({
      snapshot: { status: 'complete' },
      issues: [
        {
          severity: 'warning',
          code: 'RESOLVE_FAILED',
          stage: 'read',
          details: { at: 'tabs/Thing.mystery', types: ['CustomTab'], tier: 'other' },
        },
      ],
    });
  });

  it('names the files of types the Salesforce library does not know on a line of their own, and not as warnings', async () => {
    const { dir, env } = setUp();
    // The org lists the components, as a real one does. Their files come back, and nothing can place them.
    mock.extraTypes = ['Mystery', 'Riddle'];
    mock.extraListed = { Mystery: ['First'], Riddle: ['One', 'Two'] };
    mock.extraFiles = {
      'mystery/First.mystery': 'What is this?\n',
      'riddle/One.riddle': 'And this?\n',
      'riddle/Two.riddle': 'And this one?\n',
    };
    const HEADING =
      'Out of reach, and no warnings: no change of the source or of orglens.toml makes OrgLens read these. --json names each of them.';
    const LINES = [
      HEADING,
      '- The Salesforce library that OrgLens reads metadata with does not know the type of 3 files: 2 Riddle and 1 Mystery. They are not in the snapshot. exclude_types of the source in orglens.toml leaves such types out.',
      '',
    ];
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      [
        'Snapshot #1 of "prod" is complete for the logic tier: 2 components in 4 files (456 bytes). Something of other types is missing, and the lines below say what.',
        '',
        'TYPE       LISTED  RETRIEVED  ANALYSED',
        'ApexClass  2       2          3',
        'Mystery    1       0          0',
        'Riddle     2       0          0',
        '',
        ...classesAnalysed(3),
        ...LINES,
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    );
    const { data } = await orglensJson(dir, ['coverage', 'prod']);
    expect(data).toMatchObject({
      snapshot: { status: 'complete' },
      outOfReach: {
        hiddenCode: [],
        unknownTypes: [
          { types: ['Mystery'], places: 1 },
          { types: ['Riddle'], places: 2 },
        ],
      },
      issues: [
        ...['mystery/First.mystery', 'riddle/One.riddle', 'riddle/Two.riddle'].map((at) => ({
          severity: 'info',
          code: 'RESOLVE_FAILED',
          details: { at, tier: 'other', describedByOrg: true },
        })),
        { severity: 'info', code: 'NOT_RETRIEVED', details: { type: 'Mystery', count: 1 } },
        { severity: 'info', code: 'NOT_RETRIEVED', details: { type: 'Riddle', count: 2 } },
      ],
    });
    // With a file of a type the library knows, there is a warning too, and one file is said as one.
    mock.extraFiles = { 'mystery/First.mystery': 'What is this?\n', 'tabs/Thing.mystery': 'And that?\n' };
    mock.extraTypes = ['Mystery'];
    const both = await snapshotRun(dir, ['snapshot', 'prod', '--full'], env);
    expect(both.stdout.split('\n')[0]).toContain(
      'Something of other types is missing, and the warnings and the lines below say what.',
    );
    expect(both.stdout.split('\n').filter((line) => /RESOLVE_FAILED|NOT_RETRIEVED/.test(line))).toEqual([
      expect.stringMatching(/^warning +RESOLVE_FAILED +tabs\/Thing\.mystery could not be read as metadata/),
    ]);
    expect(both.stdout).toContain(
      `${HEADING}\n- The Salesforce library that OrgLens reads metadata with does not know the type of 1 file: 1 Mystery. It is not in the snapshot. exclude_types of the source in orglens.toml leaves the type out.\n`,
    );
    // The setting that the line names does that.
    writeFileSync(
      join(dir, 'orglens.toml'),
      `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\nexclude_types = ["Mystery"]\n`,
    );
    mock.extraFiles = {};
    const without = await snapshotRun(dir, ['snapshot', 'prod', '--full'], env);
    expect(without.stdout).toMatch(/^Mystery +left out +0 +0$/m);
    expect(without.stdout).not.toContain('Out of reach');
  });

  it('shows one row for a code of the reading that comes once for each flow, and the JSON has each issue', async () => {
    const { dir, env } = setUp();
    // Two flows come back whose latest version is a draft, and the org hands out no definition of either.
    const draft = (label: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<Flow xmlns="http://soap.sforce.com/2006/04/metadata">\n    <label>${label}</label>\n    <status>Draft</status>\n</Flow>\n`;
    mock.extraFiles = { 'flows/Alpha.flow': draft('Alpha'), 'flows/Beta.flow': draft('Beta') };
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    const rows = run.stdout.split('\n').filter((line) => line.includes('FLOW_VERSION_UNKNOWN'));
    expect(rows).toEqual([
      expect.stringMatching(
        /^warning +FLOW_VERSION_UNKNOWN +2 flows\. The first: The flow Alpha came back as a version that is Draft\. The snapshot holds no definition of the flow, which would name its active version\. It is analysed as it came, and it is not known whether another version of it is active\.$/,
      ),
    ]);
    const { data } = await orglensJson(dir, ['coverage', 'prod']);
    const issues = (data as { issues: { code: string; stage: string; component: string | null }[] }).issues;
    expect(
      issues
        .filter((issue) => issue.code === 'FLOW_VERSION_UNKNOWN')
        .map(({ stage, component }) => ({ stage, component })),
    ).toEqual([
      { stage: 'read', component: 'Flow:alpha' },
      { stage: 'read', component: 'Flow:beta' },
    ]);
  });

  it('shows one row for the files that could not be read for the same reason, and the JSON has each issue', async () => {
    const { dir, env } = setUp();
    // Three files in the folder of custom tabs that are no custom tab, and one in the folder of Lightning pages.
    mock.extraFiles = {
      'flexipages/Thing.mystery': 'What is this?\n',
      'tabs/First.mystery': 'And this?\n',
      'tabs/Second.mystery': 'And this one?\n',
      'tabs/Third.mystery': 'Or this?\n',
    };
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    const rows = run.stdout.split('\n').filter((line) => line.includes('RESOLVE_FAILED'));
    expect(rows).toEqual([
      'warning   RESOLVE_FAILED  flexipages/Thing.mystery could not be read as metadata: The file belongs to no metadata type that is known. It is counted with the type FlexiPage, which is outside the logic tier, and does not make the snapshot partial.',
      'warning   RESOLVE_FAILED  3 issues of this kind. The first: tabs/First.mystery could not be read as metadata: The file belongs to no metadata type that is known. It is counted with the type CustomTab, which is outside the logic tier, and does not make the snapshot partial.',
    ]);
    // The report of the snapshot that is stored says the same.
    const coverage = await orglens(dir, ['coverage', 'prod'], env);
    expect(coverage.stdout.split('\n').filter((line) => line.includes('RESOLVE_FAILED'))).toEqual(rows);
    const { data } = await orglensJson(dir, ['coverage', 'prod']);
    const issues = (data as { issues: { code: string; details: { at?: string; types?: string[] } }[] }).issues;
    expect(
      issues
        .filter((issue) => issue.code === 'RESOLVE_FAILED')
        .map(({ details }) => `${details.at ?? ''} ${(details.types ?? []).join()}`),
    ).toEqual([
      'flexipages/Thing.mystery FlexiPage',
      'tabs/First.mystery CustomTab',
      'tabs/Second.mystery CustomTab',
      'tabs/Third.mystery CustomTab',
    ]);
  });

  it('keeps the files apart whose type nothing tells, by their folder, and the files of other types that say the same', async () => {
    const { dir, env } = setUp();
    // Two folders that neither the Salesforce library nor the org knows a type for, and two it knows types of
    // the logic tier for. A message about a file of that tier does not name its types.
    mock.extraFiles = {
      'aaa/One.mystery': 'What is this?\n',
      'aaa/Two.mystery': 'And this?\n',
      'classes/Thing.mystery': 'And this one?\n',
      'objects/Thing.mystery': 'Or this?\n',
      'zzz/Three.mystery': 'Or this one?\n',
    };
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(5);
    const said = 'could not be read as metadata: The file belongs to no metadata type that is known.';
    expect(run.stdout.split('\n').filter((line) => line.includes('RESOLVE_FAILED'))).toEqual([
      `error     RESOLVE_FAILED  2 issues of this kind. The first: aaa/One.mystery ${said}`,
      `error     RESOLVE_FAILED  classes/Thing.mystery ${said}`,
      `error     RESOLVE_FAILED  objects/Thing.mystery ${said}`,
      `error     RESOLVE_FAILED  zzz/Three.mystery ${said}`,
    ]);
    const { data } = await orglensJson(dir, ['coverage', 'prod']);
    const issues = (data as { issues: { code: string; details: { at?: string; types?: string[] } }[] }).issues;
    expect(
      issues
        .filter((issue) => issue.code === 'RESOLVE_FAILED')
        .map(({ details }) => [details.at, (details.types ?? ['none told']).length > 0]),
    ).toEqual([
      ['aaa/One.mystery', false],
      ['aaa/Two.mystery', false],
      ['classes/Thing.mystery', true],
      ['objects/Thing.mystery', true],
      ['zzz/Three.mystery', false],
    ]);
  });

  it('shows one row for the files of a folder that the Salesforce library says the same of, each with its own name', async () => {
    const { dir, env } = setUp();
    // A file with the ending of a file beside a source file, and no source file: the library cannot place it,
    // and says of every file of the folder that it cannot tell its type, with the path of the file.
    mock.extraFiles = {
      'mysteries/A.mystery': 'What is this?\n',
      'mysteries/B.mystery': 'And this?\n',
      'mysteries/Stray.mystery-meta.xml': '<?xml version="1.0" encoding="UTF-8"?>\n<Mystery/>\n',
    };
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(5);
    expect(run.stdout.split('\n').filter((line) => line.includes('RESOLVE_FAILED'))).toEqual([
      'error     RESOLVE_FAILED  3 issues of this kind. The first: mysteries/A.mystery could not be read as metadata: mysteries/A.mystery: Could not infer a metadata type',
    ]);
  });

  it('leaves out the types that orglens.toml names, and says in the report that they were not read', async () => {
    const { dir, env } = setUp();
    mock.extraTypes = ['Dashboard', 'Report'];
    writeFileSync(
      join(dir, 'orglens.toml'),
      `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\nexclude_types = ["Report", "Reprot"]\n`,
    );
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      [
        'Snapshot #1 of "prod" is complete: 2 components in 4 files (456 bytes).',
        '',
        'TYPE       LISTED    RETRIEVED  ANALYSED',
        'ApexClass  2         2          3',
        'Report     left out  0          0',
        '',
        '1 more type has no components.',
        '',
        'SEVERITY  CODE               WHAT',
        'info      TYPES_EXCLUDED     1 type is left out of the snapshot, as exclude_types of the source says: Report. The org was not asked for its components.',
        'warning   TYPE_NOT_EXCLUDED  exclude_types of the source names Reprot, and the org describes no metadata type of that name. Nothing was left out for it.',
        '',
        ...classesAnalysed(3),
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    );
    // The org was asked for the two types that are read.
    expect([...mock.listed].sort()).toEqual(['ApexClass', 'Dashboard']);
    const { data } = await orglensJson(dir, ['status']);
    expect(data).toMatchObject({ sources: [{ name: 'prod', excludeTypes: ['Report', 'Reprot'] }] });
    // The coverage says the same later, as text and as JSON that matches the schema.
    const coverage = await orglensJson(dir, ['coverage', 'prod']);
    expect((coverage.data as { types: unknown[] }).types).toContainEqual({
      type: 'Report',
      listed: 0,
      retrieved: 0,
      analysed: 0,
      listing: 'excluded',
      note: 'The configuration leaves this type out (exclude_types).',
      packaged: 0,
    });
    expect((await orglens(dir, ['coverage', 'prod'])).stdout).toContain('Report     left out  0          0');
  });

  it('counts what the snapshot holds, with a component that came back although the org had not listed it', async () => {
    const { dir, env } = setUp();
    mock.unlisted = ['GreeterTest'];
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      [
        'Snapshot #1 of "prod" is complete: 2 components in 4 files (456 bytes).',
        '',
        'TYPE       LISTED  RETRIEVED             ANALYSED',
        'ApexClass  1       1 (and 1 not listed)  3',
        '',
        'SEVERITY  CODE                 WHAT',
        'info      UNLISTED_COMPONENTS  1 component of the type ApexClass came back that the org had not listed. It is in the snapshot. The first: GreeterTest',
        '',
        ...classesAnalysed(3),
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    );
  });

  it('says that an answer does not cover a type of which only components came back that the org had not listed', async () => {
    const { dir, env } = setUp();
    // The org lists no label and hands out the file of the labels all the same (issue 78). No analyser reads it.
    mock.extraFiles = {
      'labels/CustomLabels.labels':
        '<?xml version="1.0" encoding="UTF-8"?>\n<CustomLabels xmlns="http://soap.sforce.com/2006/04/metadata">\n' +
        '    <labels>\n        <fullName>Greeting</fullName>\n        <language>en_US</language>\n' +
        '        <protected>false</protected>\n        <shortDescription>Greeting</shortDescription>\n' +
        '        <value>Hello</value>\n    </labels>\n</CustomLabels>\n',
    };
    expect((await orglens(dir, ['snapshot', 'prod'], env)).code).toBe(0);
    const outgoing = await orglensJson(dir, ['impact', 'CustomLabels:CustomLabels', '--outgoing']);
    expect(outgoing).toMatchObject({ code: 0, data: { complete: false } });
    const types = (answer: { data: unknown }): unknown =>
      (answer.data as { notCovered: { notAnalysed: unknown[] } }).notCovered.notAnalysed;
    expect(types(outgoing)).toEqual([
      { type: 'CustomLabels', listed: 0, retrieved: 0, listing: 'ok', readInPart: false },
    ]);
    // What refers to a class: a file of labels can name nothing but a label, so it is no gap of that answer. A class
    // is analysed (decision record 0101).
    const incoming = await orglensJson(dir, ['impact', 'Greeter']);
    expect(types(incoming)).toEqual([]);
  });

  it('names in an answer a component the org did not list that Salesforce reports to refer to the class', async () => {
    const { dir, env } = setUp();
    // An email template that the org does not list, as one of a folder its listing does not go through, names the
    // class. Its id is none the org listed (decision record 0226).
    mock.dependencies = [
      ...(mock.dependencies ?? []),
      {
        MetadataComponentId: '00Xxx0000000009AAA',
        MetadataComponentName: 'Receipt_Note',
        MetadataComponentNamespace: null,
        MetadataComponentType: 'EmailTemplate',
        RefMetadataComponentId: '01pxx0000000000AAA',
        RefMetadataComponentName: 'Greeter',
        RefMetadataComponentNamespace: null,
        RefMetadataComponentType: 'ApexClass',
      },
    ];
    const taken = await snapshotRun(dir, ['snapshot', 'prod'], env);
    // The snapshot holds what the org handed out, and the analysis read all of it.
    expect(taken).toMatchObject({ code: 0 });
    expect(taken.stdout.split('\n')).toEqual(
      expect.arrayContaining([
        'Cross-check: the Dependency API of Salesforce reports 2 rows. No answer shows that a row is missing.',
        '1 row names a component the org did not list, and is not compared.',
        '1 of them is from 1 component of an analysed type that the org did not list, which the snapshot does not hold: EmailTemplate 1. An answer about a component that one of them refers to names it.',
      ]),
    );
    expect(taken.stdout).toMatch(
      /^warning +NOT_LISTED +1 +Salesforce reports that a component of the type EmailTemplate, which it names "Receipt_Note", /m,
    );

    // The answer about the class names the template apart from its results, and ends with 5: it may miss it.
    const answer = await orglens(dir, ['impact', 'Greeter']);
    expect(answer).toMatchObject({ code: 5, stderr: '' });
    const lines = answer.stdout.split('\n');
    expect(lines.find((line) => line.startsWith('The answer is not complete'))).toContain(
      'Salesforce reports 1 component that the org did not list and that refers to a component of the answer',
    );
    const at = lines.findIndex((line) => line.startsWith('Salesforce reports that 1 component'));
    expect(lines.slice(at, at + 3)).toEqual([
      'Salesforce reports that 1 component the org did not list refers to a component of the answer. The snapshot does not hold it, so nothing of it was read and it is no result. Salesforce may report only a part of what such a component refers to:',
      'TYPE           NAME          REFERS TO',
      'EmailTemplate  Receipt_Note  ApexClass:greeter',
    ]);
    expect(await orglensJson(dir, ['impact', 'Greeter'])).toMatchObject({
      code: 5,
      data: {
        complete: false,
        mayMiss: true,
        results: [],
        notCovered: {
          notListed: [{ type: 'EmailTemplate', name: 'Receipt_Note', refersTo: 'ApexClass:greeter' }],
          notListedCutOff: [],
        },
      },
    });
    // A method of the class is of it: a row of the API names the class.
    expect((await orglensJson(dir, ['impact', 'Greeter.greet'])).data).toMatchObject({
      notCovered: { notListed: [{ type: 'EmailTemplate', name: 'Receipt_Note', refersTo: 'ApexClass:greeter' }] },
    });
    // The other class is not what the template names, and what the class refers to is another question.
    for (const question of [['GreeterTest'], ['Greeter', '--outgoing']]) {
      expect(await orglensJson(dir, ['impact', ...question])).toMatchObject({
        code: 0,
        data: { mayMiss: false, notCovered: { notListed: [], notListedCutOff: [] } },
      });
    }
    // The coverage has the comparison, which matches the schema.
    expect((await orglensJson(dir, ['coverage', 'prod'])).data).toMatchObject({
      crossCheck: {
        comparison: {
          rowsNotMatched: 1,
          notListed: [{ type: 'EmailTemplate', components: 1, rows: 1, whole: true }],
          fromNotListed: [{ type: 'EmailTemplate', name: 'Receipt_Note', to: 'ApexClass:greeter' }],
        },
      },
    });
  });

  it('leaves the Dependency API unasked with --no-cross-check, and says so', async () => {
    const { dir, env } = setUp();
    const run = await snapshotRun(dir, ['snapshot', 'prod', '--no-cross-check'], env);
    expect(run.code).toBe(0);
    expect(run.stderr.split('\n').slice(-3)).toEqual([
      'Snapshot #1: 1 of 1 chunk is stored.',
      'Snapshot #1: its files are stored. Analysing them.',
      '',
    ]);
    expect(run.stdout.split('\n').slice(-5)).toEqual([
      '',
      'The Dependency API of Salesforce was not asked for this snapshot. Its analysis is not cross-checked.',
      '',
      ...OBJECTS_LISTED,
    ]);
    expect(mock.queries).toEqual([]);
    expect(await orglensJson(dir, ['coverage', 'prod'])).toMatchObject({ data: { crossCheck: null, issues: [] } });
  });

  it('takes the snapshot of an org that gives no list of its objects all the same, and says so', async () => {
    const { dir, env } = setUp();
    mock.objects = null;
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    // A snapshot is not partial for it, and its analysis is complete: only what Apex names is known from less.
    expect(run.code).toBe(0);
    expect(run.stdout.split('\n').slice(5, 8)).toEqual([
      'SEVERITY  CODE                  WHAT',
      'warning   OBJECT_LIST_NOT_READ  The org gave no list of its objects (API_DISABLED_FOR_ORG). An object of Salesforce that the snapshot holds no file of is known to the analysis only where the short lists of OrgLens name it.',
      '',
    ]);
    expect(run.stdout.split('\n').slice(-2)).toEqual([
      'Objects: the org gave no list of its objects (API_DISABLED_FOR_ORG). An object of Salesforce that the snapshot holds no file of is known only where the short lists of OrgLens name it. It took less than a second.',
      '',
    ]);
    expect(await orglensJson(dir, ['coverage', 'prod'])).toMatchObject({
      code: 0,
      data: {
        snapshot: { status: 'complete' },
        analysis: { complete: true },
        descriptions: { list: { state: 'none', objects: 0, code: 'API_DISABLED_FOR_ORG' } },
        issues: [{ stage: 'read', severity: 'warning', code: 'OBJECT_LIST_NOT_READ' }],
      },
    });
  });

  it('takes the snapshot of an org without the Dependency API all the same, and says that nothing was compared', async () => {
    const { dir, env } = setUp();
    mock.dependencies = null;
    const run = await snapshotRun(dir, ['snapshot', 'prod'], env);
    // A snapshot is not partial for it: every file was read. The analysis is not held against anything.
    expect(run.code).toBe(0);
    expect(run.stdout.split('\n').slice(5)).toEqual([
      'SEVERITY  CODE                  WHAT',
      'warning   CROSS_CHECK_NOT_READ  The Dependency API of the org gave no answer (INVALID_TYPE). What the analysis of this snapshot finds is not held against what Salesforce knows.',
      '',
      ...classesAnalysed(3),
      'Cross-check: the Dependency API of Salesforce gave no answer (INVALID_TYPE). Nothing was compared.',
      '',
      ...OBJECTS_LISTED,
    ]);
    expect(await orglensJson(dir, ['coverage', 'prod'])).toMatchObject({
      code: 0,
      data: {
        snapshot: { status: 'complete' },
        analysis: { complete: true },
        crossCheck: { state: 'none', rows: 0, code: 'INVALID_TYPE', comparison: null },
        issues: [{ stage: 'read', severity: 'warning', code: 'CROSS_CHECK_NOT_READ' }],
      },
    });
  });

  it('keeps a snapshot that was interrupted, shows it in the status, and continues it or gives it up', async () => {
    const { dir, env } = setUp();
    mock.retrieveFault = 'REQUEST_LIMIT_EXCEEDED';
    const stopped = await orglens(dir, ['snapshot', 'prod'], env);
    expect(stopped.code).toBe(1);
    expect(stopped.stdout).toBe('');
    expect(stopped.stderr.split('\n').slice(-3)).toEqual([
      'error: The org of the source "prod" refused a request for its metadata. REQUEST_LIMIT_EXCEEDED: The org is busy',
      'hint: Run the command again: snapshot #1 is picked up where it stopped. With --restart it is given up and a new one is taken.',
      '',
    ]);
    const json = await orglensJson(dir, ['snapshot', 'prod'], env);
    expect(json).toMatchObject({
      code: 1,
      ok: false,
      error: {
        code: 'SOURCE_READ_FAILED',
        details: { reason: 'REQUEST_REFUSED', source: 'prod', code: 'REQUEST_LIMIT_EXCEEDED', snapshot: 1 },
      },
    });

    const status = await orglens(dir, ['status']);
    expect(status.stdout.replace(TIME, 'TIME').split('\n').slice(-4)).toEqual([
      'SOURCE  KIND  SNAPSHOTS  LATEST SNAPSHOT  ANALYSED',
      'prod    org   0          none',
      'Snapshot #1 of "prod" was begun TIME and has not ended: 0 of 1 chunk is stored. "orglens snapshot prod" continues it.',
      '',
    ]);
    expect(await orglensJson(dir, ['status'])).toMatchObject({
      data: {
        sources: [{ snapshots: 0, latestSnapshot: null, unfinishedSnapshot: { id: 1, chunksDone: 0, chunks: 1 } }],
      },
    });
    expect((await orglens(dir, ['coverage', 'prod'])).stderr).toContain(
      'There is no snapshot of the source "prod" yet.',
    );

    mock.retrieveFault = null;
    const continued = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(continued.code).toBe(0);
    expect(continued.stderr.split('\n')).toEqual([
      'Logged in to the org of "prod". It is read with API version 66.0.',
      'Snapshot #1 was interrupted and is continued: 0 of 1 chunk is stored.',
      'Snapshot #1: 1 of 1 chunk is stored.',
      'Snapshot #1: every chunk is done. Asking the Dependency API of Salesforce which references it knows.',
      'Snapshot #1: its files are stored. Analysing them.',
      '',
    ]);
    expect(continued.stdout.replace(TIME, 'TIME').split('\n')).toEqual([
      'Snapshot #1 of "prod" is complete: 2 components in 4 files (456 bytes).',
      '',
      'TYPE       LISTED  RETRIEVED  ANALYSED',
      'ApexClass  2       2          3',
      '',
      'SEVERITY  CODE              WHAT',
      // It was continued twice: once by the run that asked for JSON and was refused as well, once by this one.
      ...Array.from(
        { length: 2 },
        () =>
          'info      SNAPSHOT_RESUMED  The snapshot was interrupted and continued at TIME. What it holds was read from the org at more than one time.',
      ),
      '',
      ...classesAnalysed(3),
      ...CROSS_CHECKED,
      ...OBJECTS_LISTED,
    ]);

    // With --restart an interrupted snapshot is given up, and a new one is taken. Both retrieve every class with
    // --full: a refresh of snapshot #1 would take them over and retrieve nothing.
    mock.retrieveFault = 'REQUEST_LIMIT_EXCEEDED';
    await orglens(dir, ['snapshot', 'prod', '--full'], env);
    mock.retrieveFault = null;
    const restarted = await orglensJson(dir, ['snapshot', 'prod', '--restart', '--full'], env);
    // Its chunks are planned by the sizes of snapshot #1, the latest that ended (decision record 0165).
    expect(restarted).toMatchObject({
      code: 0,
      data: {
        snapshot: { id: 3, status: 'complete' },
        issues: [{ code: 'CHUNKS_SIZED', details: { snapshot: 1, members: 2, measured: 2 } }],
      },
    });
    expect(await orglensJson(dir, ['coverage', 'prod', '--snapshot', '2'])).toMatchObject({
      data: {
        snapshot: { id: 2, status: 'failed' },
        issues: [{ code: 'CHUNKS_SIZED' }, { code: 'SNAPSHOT_GIVEN_UP' }],
      },
    });
  });

  it('takes over in the next snapshot what the org lists unchanged, retrieves the rest, and everything with --full', async () => {
    const { dir, env } = setUp();
    await orglens(dir, ['snapshot', 'prod'], env);
    mock.operations.length = 0;
    const refreshed = await snapshotRun(dir, ['snapshot', 'prod'], env);
    expect(refreshed).toEqual({
      code: 0,
      stderr: [
        'Logged in to the org of "prod". It is read with API version 66.0.',
        'Asking the org what it holds: 1 of 1 request answered.',
        'Snapshot #2 refreshes snapshot #1: the org lists 2 components, of which 2 are taken over unchanged. No chunk is left to retrieve.',
        'Snapshot #2: every chunk is done. Asking the Dependency API of Salesforce which references it knows.',
        'Snapshot #2: its files are stored. Analysing them.',
        '',
      ].join('\n'),
      stdout: [
        'Snapshot #2 of "prod" is complete: 2 components in 4 files (456 bytes).',
        '',
        'TYPE       LISTED  RETRIEVED  ANALYSED',
        'ApexClass  2       2          3',
        '',
        'SEVERITY  CODE                WHAT',
        'info      SNAPSHOT_REFRESHED  The snapshot refreshes snapshot #1. 2 components that the org lists with the id and the date of change they had then were taken over from it and not retrieved again: 2 of the type ApexClass. What else the org lists was retrieved.',
        // The org reports no row of the two classes, so the refresh keeps none of them (decision record 0179).
        'info      CROSS_CHECK_KEPT    The cross-check kept 0 rows of the Dependency API of snapshot #1, which the snapshot refreshes, of 2 components the refresh took over whose rows that snapshot read whole: ApexClass 2. It asked the org for every type as a whole snapshot does, and where the rows of one of these types are near the limit, for those of its other components and of one it kept.',
        '',
        ...classesAnalysed(3),
        ...CROSS_CHECKED,
        ...OBJECTS_LISTED,
      ].join('\n'),
    });
    // Nothing was retrieved.
    expect(mock.operations).toEqual(['describeMetadata', 'listMetadata']);

    // The org lists the class `Greeter` with another date of change, so the next refresh retrieves it, and takes over
    // the other one. The class it retrieves is three bytes shorter.
    mock.classes = {
      ...mock.classes,
      Greeter: "public class Greeter {\n    public String greet() { return 'Hi'; }\n}\n",
    };
    mock.modifiedAt = { Greeter: '2026-02-02T09:00:00.000Z' };
    mock.operations.length = 0;
    const changed = await orglensJson(dir, ['snapshot', 'prod'], env);
    expect(changed).toMatchObject({
      code: 0,
      data: {
        snapshot: { id: 3, status: 'complete', files: 4, bytes: 453, refreshedFrom: 2, takenOver: 1 },
        types: [
          {
            type: 'ApexClass',
            listed: 2,
            retrieved: 2,
            analysed: 3,
            note: '1 component was taken over from the snapshot this one refreshes, where the org lists it as unchanged since.',
          },
        ],
        issues: [
          { code: 'SNAPSHOT_REFRESHED', details: { snapshot: 2, takenOver: 1, types: { ApexClass: 1 } } },
          // Snapshot #2 took the size of the class over with its files.
          { code: 'CHUNKS_SIZED', details: { snapshot: 2, members: 1, measured: 1 } },
          // The class it took over has no row, which it keeps (decision record 0179).
          {
            code: 'CROSS_CHECK_KEPT',
            details: { keptFrom: 2, rows: 0, components: 1, types: { ApexClass: 1 }, why: null },
          },
        ],
      },
    });
    expect(mock.operations).toEqual([
      'describeMetadata',
      'listMetadata',
      'retrieve',
      'checkRetrieveStatus',
      'checkRetrieveStatus',
    ]);

    // With --full every class is retrieved, and of the snapshot before only its sizes count.
    mock.operations.length = 0;
    const full = await orglensJson(dir, ['snapshot', 'prod', '--full'], env);
    expect(full).toMatchObject({
      code: 0,
      data: {
        snapshot: { id: 4, status: 'complete', files: 4, bytes: 453, refreshedFrom: null, takenOver: 0 },
        types: [{ type: 'ApexClass', listed: 2, retrieved: 2, analysed: 3, note: null }],
        issues: [{ code: 'CHUNKS_SIZED', details: { snapshot: 3, members: 2, measured: 2 } }],
      },
    });
    expect(mock.operations).toEqual([
      'describeMetadata',
      'listMetadata',
      'retrieve',
      'checkRetrieveStatus',
      'checkRetrieveStatus',
    ]);
  });

  it('lists the snapshots of an org: a refresh, one that has not ended, one that was given up', async () => {
    const { dir, env } = setUp();
    expect((await orglens(dir, ['snapshot', 'prod'], env)).code).toBe(0);
    expect((await orglens(dir, ['snapshot', 'prod'], env)).code).toBe(0);
    mock.retrieveFault = 'REQUEST_LIMIT_EXCEEDED';
    expect((await orglens(dir, ['snapshot', 'prod', '--full'], env)).code).toBe(1);
    mock.retrieveFault = null;
    /** The cells of each line of the list, with each time written as `TIME`. */
    const listed = async (): Promise<string[][]> =>
      (await orglens(dir, ['snapshots', 'list'])).stdout
        .replace(TIME, 'TIME')
        .split('\n')
        .map((line) => line.split(/ {2,}/));
    const analysed = `by engine ${engineVersion()}`;
    const latestLine =
      'A command reads the latest snapshot of a source where no number is given. --snapshot <number>, or <source>@<number> for compare, names another.';
    expect(await listed()).toEqual([
      ['SNAPSHOT', 'SOURCE', 'KIND', 'STATUS', 'ENDED', 'ANALYSED', 'READ FROM'],
      ['#1', 'prod', 'org', 'complete', 'TIME', analysed, `org ${ORG_ID}`],
      ['#2', 'prod', 'org', 'complete, latest', 'TIME', analysed, `org ${ORG_ID}, refreshes #1`],
      ['#3', 'prod', 'org', 'running', 'not yet', `org ${ORG_ID}`],
      [''],
      ['Snapshot #3 of "prod" was begun TIME and has not ended. "orglens snapshot prod" continues it.'],
      [latestLine],
      [''],
    ]);
    // The org of the snapshot that has not ended stands in its column, after the empty cell of its analysis.
    const lines = (await orglens(dir, ['snapshots', 'list'])).stdout.split('\n');
    expect(lines[3]?.indexOf(`org ${ORG_ID}`)).toBe(lines[0]?.indexOf('READ FROM'));
    expect(await orglensJson(dir, ['snapshots', 'list', 'prod'])).toMatchObject({
      code: 0,
      data: {
        snapshots: [
          { id: 1, kind: 'org', apiVersion: '66.0', orgId: ORG_ID, refreshedFrom: null, latest: false },
          { id: 2, refreshedFrom: 1, latest: true, analysis: { components: 3 } },
          { id: 3, status: 'running', finishedAt: null, analysis: null, latest: false },
        ],
      },
    });

    // A snapshot of a source that is no longer declared is not continued by a command that names the source.
    expect((await orglens(dir, ['source', 'remove', 'prod'])).code).toBe(0);
    expect((await listed()).slice(-5)).toEqual([
      [''],
      ['Snapshot #3 of "prod" was begun TIME and has not ended.'],
      ['The source "prod" is no longer declared in orglens.toml. Its snapshots stay in the database.'],
      [latestLine],
      [''],
    ]);
    expect(await orglensJson(dir, ['snapshots', 'list', 'prod'])).toMatchObject({
      data: { snapshots: [{ id: 1, declared: false }, { id: 2 }, { id: 3 }] },
    });

    // Declared again, the snapshot that has not ended is given up, and a new one is taken.
    expect((await orglens(dir, ['source', 'add', 'prod', '--kind', 'org', '--org-id', ORG_ID])).code).toBe(0);
    expect((await orglens(dir, ['snapshot', 'prod', '--restart', '--full'], env)).code).toBe(0);
    expect((await listed()).slice(1, 6)).toEqual([
      ['#1', 'prod', 'org', 'complete', 'TIME', analysed, `org ${ORG_ID}`],
      ['#2', 'prod', 'org', 'complete', 'TIME', analysed, `org ${ORG_ID}, refreshes #1`],
      ['#3', 'prod', 'org', 'failed', 'TIME', `org ${ORG_ID}`],
      ['#4', 'prod', 'org', 'complete, latest', 'TIME', analysed, `org ${ORG_ID}`],
      [''],
    ]);
  });

  it('ends with 4 and stores nothing when the login does not work', async () => {
    const { dir, env } = setUp();
    mock.refusal = "user hasn't approved this consumer";
    try {
      const run = await orglensJson(dir, ['snapshot', 'prod'], env);
      expect(run).toMatchObject({
        code: 4,
        ok: false,
        error: { code: 'LOGIN_FAILED', details: { reason: 'JWT_REJECTED' } },
      });
      expect(mock.operations).toEqual([]);
    } finally {
      mock.refusal = null;
    }
  });
});
