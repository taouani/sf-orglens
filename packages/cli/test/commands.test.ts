import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EngineError, engineVersion, ERROR_CODES, type ErrorCode } from '@sf-orglens/engine';
import { createWriter, EXIT, printable, table } from '../src/output.ts';
import { commitAll as commitAllIn, withoutGit } from './helpers/git.ts';
import { matchesSchema, orglens, orglensJson, outputSchema, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

/** A workspace named "test" in a new folder. */
async function workspace(): Promise<string> {
  const dir = dirs.next();
  expect((await orglens(dir, ['init', '--name', 'test'])).code).toBe(0);
  return dir;
}

const config = (dir: string): string => readFileSync(join(dir, 'orglens.toml'), 'utf8');

describe('orglens init', () => {
  it('creates a workspace in the current folder and says what it wrote', async () => {
    const dir = dirs.next();
    const run = await orglens(dir, ['init']);
    expect(run).toEqual({
      code: 0,
      stderr: '',
      stdout: [
        `Created a workspace in ${dir}.`,
        '  created orglens.toml',
        '  created .orglens/.gitignore',
        '  created .orglens/orglens.db',
        'Next: declare an org, a sandbox or a repository folder with "orglens source add".',
        '',
      ].join('\n'),
    });
    const again = await orglens(dir, ['init']);
    expect(again.stdout).toBe(`The workspace in ${dir} is complete. Nothing was changed.\n`);
    expect(again.code).toBe(0);
  });

  it('completes a workspace that came with a repository', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n');
    const run = await orglens(dir, ['init']);
    expect(run.stdout).toBe(
      `Completed the workspace in ${dir}. orglens.toml was not changed.\n  created .orglens/.gitignore\n  created .orglens/orglens.db\n`,
    );
  });

  it('takes the folder as an argument, from --workspace or from ORGLENS_WORKSPACE', async () => {
    const base = dirs.next();
    const byArgument = await orglensJson(base, ['init', 'one', '--name', 'One']);
    expect(byArgument).toMatchObject({
      code: 0,
      command: 'init',
      ok: true,
      data: {
        root: join(base, 'one'),
        created: ['orglens.toml', '.orglens/.gitignore', '.orglens/orglens.db'],
        existing: false,
      },
      warnings: [],
      error: null,
    });
    expect(config(join(base, 'one'))).toContain('name = "One"');

    const other = dirs.next();
    expect((await orglensJson(base, ['init', '--workspace', join(other, 'two')])).data).toMatchObject({
      root: join(other, 'two'),
    });
    expect((await orglensJson(base, ['init'], { ORGLENS_WORKSPACE: join(other, 'three') })).data).toMatchObject({
      root: join(other, 'three'),
    });
  });

  it('rejects a folder that is given twice', async () => {
    const run = await orglens(dirs.next(), ['init', 'one', '--workspace', 'two']);
    expect(run).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: The folder was given twice: as an argument and with --workspace. Give it once.\n',
    });
  });

  it('refuses a folder inside a workspace', async () => {
    const dir = await workspace();
    mkdirSync(join(dir, 'inner'));
    // The workspace above is named by its real path: on macOS the folder for temporary files is a link.
    const root = realpathSync(dir);
    const run = await orglens(join(dir, 'inner'), ['init']);
    expect(run).toEqual({
      code: 2,
      stdout: '',
      stderr: `error: This folder is inside the workspace at ${root}.\nhint: One workspace covers all folders below it. Declare the sources there.\n`,
    });
    const json = await orglensJson(join(dir, 'inner'), ['init']);
    expect(json).toMatchObject({ code: 2, ok: false, data: null, command: 'init' });
    expect(json.error).toMatchObject({ code: 'WORKSPACE_EXISTS', details: { root } });
  });
});

describe('orglens source', () => {
  it('adds, lists and removes sources', async () => {
    const dir = await workspace();
    const before = config(dir);
    expect(await orglens(dir, ['source', 'list'])).toEqual({
      code: 0,
      stderr: '',
      stdout: 'No sources are declared. Declare one with "orglens source add".\n',
    });

    const add = await orglens(dir, [
      'source',
      'add',
      'prod',
      '--kind',
      'org',
      '--org-id',
      '00D000000000009',
      '--description',
      'Production',
    ]);
    expect(add).toEqual({ code: 0, stderr: '', stdout: 'Added the source "prod" (org) to orglens.toml.\n' });
    await orglens(dir, ['source', 'add', 'uat', '--kind', 'sandbox', '--sandbox-of', 'prod', '--sandbox-name', 'uat']);
    const git = await orglensJson(dir, [
      'source',
      'add',
      'emea',
      '--kind=git',
      '--ref',
      'main',
      '--path',
      'core',
      '--path',
      'emea',
      '--tracks',
      'prod',
    ]);
    expect(git).toMatchObject({
      code: 0,
      command: 'source add',
      data: {
        source: {
          name: 'emea',
          kind: 'git',
          description: null,
          repo: '.',
          ref: 'main',
          paths: ['core', 'emea'],
          tracks: 'prod',
        },
      },
    });

    const list = await orglens(dir, ['source', 'list']);
    expect(list.stdout).toBe(
      [
        'NAME  KIND     POINTS AT                                       DESCRIPTION',
        'prod  org      org id 00D000000000009                          Production',
        'uat   sandbox  sandbox of prod, sandbox name uat',
        'emea  git      repo ., ref main, paths core emea, tracks prod',
        '',
      ].join('\n'),
    );
    const listed = await orglensJson(dir, ['source', 'list']);
    expect((listed.data as { sources: { name: string }[] }).sources.map((source) => source.name)).toEqual([
      'prod',
      'uat',
      'emea',
    ]);

    const inUse = await orglens(dir, ['source', 'remove', 'prod']);
    expect(inUse).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: The source "prod" is referred to by: uat, emea.\nhint: Remove or change those sources first.\n',
    });
    expect((await orglensJson(dir, ['source', 'remove', 'emea'])).data).toEqual({ removed: 'emea' });
    expect((await orglens(dir, ['source', 'remove', 'uat'])).stdout).toBe(
      'Removed the source "uat" from orglens.toml. Snapshots of it stay in the database.\n',
    );
    expect((await orglens(dir, ['source', 'remove', 'prod'])).code).toBe(0);
    expect(config(dir)).toBe(before);
  });

  it('rejects an option that belongs to another kind of source, before anything is read', async () => {
    const run = await orglens(dirs.next(), ['source', 'add', 'prod', '--kind', 'org', '--path', 'force-app']);
    expect(run).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: --path does not apply to a source of kind "org".\nhint: It applies to: --kind git.\n',
    });
    const json = await orglensJson(dirs.next(), ['source', 'add', 'repo', '--kind', 'git', '--org-id', 'x']);
    expect(json.error).toEqual({
      code: 'USAGE',
      message: '--org-id does not apply to a source of kind "git".',
      hint: 'It applies to: --kind org, --kind sandbox.',
      details: {},
    });
  });

  it('rejects every option that belongs to another kind of source', async () => {
    const options: readonly (readonly [string, readonly string[]])[] = [
      ['--org-id', ['git']],
      ['--login-url', ['git']],
      ['--sandbox-of', ['org', 'git']],
      ['--sandbox-name', ['org', 'git']],
      ['--repo', ['org', 'sandbox']],
      ['--ref', ['org', 'sandbox']],
      ['--path', ['org', 'sandbox']],
      ['--tracks', ['org', 'sandbox']],
    ];
    const dir = await workspace();
    const before = config(dir);
    for (const [option, kinds] of options) {
      for (const kind of kinds) {
        const run = await orglens(dir, ['source', 'add', 'one', '--kind', kind, option, 'x']);
        expect(run, `${option} with --kind ${kind}`).toMatchObject({ code: 2, stdout: '' });
        expect(run.stderr).toContain(`${option} does not apply to a source of kind "${kind}".`);
      }
    }
    expect(config(dir)).toBe(before);
  });

  it('names every problem of a source that breaks a rule, with the key it belongs to', async () => {
    const dir = await workspace();
    const run = await orglens(dir, [
      'source',
      'add',
      's',
      '--kind',
      'org',
      '--org-id',
      'bad',
      '--login-url',
      'http://x',
    ]);
    expect(run.code).toBe(2);
    expect(run.stderr.split('\n')).toEqual([
      expect.stringMatching(/^error: org_id: "bad" is not an org id/) as string,
      '  login_url: A login URL starts with https:// and contains no spaces.',
      '',
    ]);
  });

  it('reports a source that breaks a rule, one that exists and one that does not', async () => {
    const dir = await workspace();
    await orglens(dir, ['source', 'add', 'prod', '--kind', 'org']);
    const text = config(dir);

    const invalid = await orglensJson(dir, ['source', 'add', 'Prod 2', '--kind', 'org']);
    expect(invalid).toMatchObject({ code: 2, ok: false, command: 'source add' });
    expect(invalid.error?.code).toBe('SOURCE_INVALID');
    expect((await orglensJson(dir, ['source', 'add', 'prod', '--kind', 'git'])).error?.code).toBe('SOURCE_EXISTS');
    const missing = await orglensJson(dir, ['source', 'remove', 'nobody']);
    expect(missing.code).toBe(2);
    expect(missing.error?.code).toBe('SOURCE_NOT_FOUND');
    expect(config(dir)).toBe(text);
  });

  it('needs a workspace', async () => {
    const run = await orglens(dirs.next(), ['source', 'list']);
    expect(run).toEqual({
      code: 2,
      stdout: '',
      stderr:
        'error: No orglens.toml in this folder or in a folder above it.\nhint: Create a workspace with: orglens init\n',
    });
  });
});

describe('orglens status', () => {
  it('shows the workspace, the database and the sources', async () => {
    const dir = await workspace();
    await orglens(dir, ['source', 'add', 'prod', '--kind', 'org']);
    const run = await orglens(join(dir, '.orglens'), ['status']);
    expect(run.code).toBe(0);
    expect(run.stdout.replace(/\d+ KiB/, 'N KiB')).toBe(
      [
        `Workspace  test (${dir})`,
        'Config     orglens.toml',
        'Database   .orglens/orglens.db, schema version 25, N KiB, node:sqlite',
        '',
        'SOURCE  KIND  SNAPSHOTS  LATEST SNAPSHOT  ANALYSED',
        'prod    org   0          none',
        '',
      ].join('\n'),
    );

    const json = await orglensJson(dirs.next(), ['status', '--workspace', dir]);
    expect(json).toMatchObject({
      code: 0,
      command: 'status',
      ok: true,
      data: {
        root: dir,
        name: 'test',
        configFiles: ['orglens.toml'],
        store: { state: 'ready', schemaVersion: 25, driver: 'node:sqlite' },
        sources: [{ name: 'prod', kind: 'org', snapshots: 0, latestSnapshot: null }],
      },
    });
  });

  it('describes a database that is not there, and a workspace without sources', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n');
    const run = await orglens(dir, ['status'], { ORGLENS_SQLITE_DRIVER: 'better-sqlite3' });
    expect(run.code).toBe(0);
    const lines = run.stdout.split('\n');
    expect(lines[0]).toBe(`Workspace  ${dir}`);
    expect(lines[2]).toMatch(/^Database {3}\.orglens\/orglens\.db: missing\. \S/);
    expect(lines[4]).toBe('No sources are declared. Declare one with "orglens source add".');
  });

  it('lists every problem of an invalid configuration, and exits with 2', async () => {
    const dir = dirs.next();
    writeFileSync(
      join(dir, 'orglens.toml'),
      'schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "x"\nextra = 1\n[store]\n',
    );
    const run = await orglens(dir, ['status']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    const lines = run.stderr.trimEnd().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^error: orglens\.toml:4:1: sources\.prod\.org_id: .* \(and 2 more\)$/);
    expect(lines[1]).toMatch(/^ {2}orglens\.toml:5:1: sources\.prod\.extra: /);
    expect(lines[2]).toMatch(/^ {2}orglens\.toml:6:1: store: /);

    const json = await orglensJson(dir, ['status']);
    expect(json.code).toBe(2);
    expect(json.error?.code).toBe('CONFIG_INVALID');
    expect(json.error?.details['diagnostics']).toHaveLength(3);
  });

  it('names an environment variable that holds a wrong value, without a position', async () => {
    const dir = await workspace();
    const env = { ORGLENS_SQLITE_DRIVER: 'sqlite9', OTHER: '1' };
    await orglens(dir, ['source', 'add', 'prod', '--kind', 'org']);
    writeFileSync(join(dir, 'orglens.toml'), `${config(dir)}surprise = 1\n`);
    const run = await orglens(dir, ['status'], env);
    expect(run.code).toBe(2);
    const lines = run.stderr.trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(
      '  environment: ORGLENS_SQLITE_DRIVER: "sqlite9" is not allowed here. Use one of "node:sqlite", "better-sqlite3".',
    );
  });
});

/** The files of a small Salesforce project: one class and its description, and the project file. */
const PROJECT: Readonly<Record<string, string>> = {
  'force-app/main/default/classes/Greeter.cls': 'public class Greeter {}\n',
  'force-app/main/default/classes/Greeter.cls-meta.xml':
    '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
  'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }] }\n',
};
const PROJECT_BYTES = 23 + 175;

/** A folder with the small project and a configuration that declares it as `work`, and an org as `prod`. */
function projectWorkspace(extra: Readonly<Record<string, string>> = {}): string {
  const dir = dirs.next();
  const files = {
    ...PROJECT,
    'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n[sources.prod]\nkind = "org"\n',
    ...extra,
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, ...path.split('/')), content);
  }
  return dir;
}

/** Makes the folder a Git repository with one commit of everything in it, and returns the id of the commit. */
const commitAll = (dir: string): string => commitAllIn(dir, dirs.next());

const NO_COMMIT = 'info      COMMIT_UNKNOWN  The snapshot names no commit: the folder is not in a Git repository.';

/** A row of the analysis of an origin that found nothing in the project of these tests. */
const NONE_FOUND = { components: 0, failedFiles: 0, references: 0, unresolved: 0, pathsNotFollowed: 0 };

/** What the analysis says about the project of these tests: one class, which has no member and uses no type. */
const ONE_CLASS_ANALYSED = [
  `Analysed by engine ${engineVersion()}: 1 component, 0 references.`,
  '',
  'ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ',
  'parser:xml         0           0           0             0                   0',
  'parser:formula     0           0           0             0                   0',
  'parser:flow        0           0           0             0                   0',
  'parser:apex        1           0           0             0                   0',
  'parser:javascript  0           0           0             0                   0',
  'parser:markup      0           0           0             0                   0',
];

describe('orglens snapshot and coverage', () => {
  it('takes a snapshot of a folder, says what it holds, and shows it again', async () => {
    const dir = projectWorkspace();
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken.stderr).toBe('');
    expect(taken.stdout.split('\n')).toEqual([
      `Snapshot #1 of "work" is complete: 1 component in 2 files (${String(PROJECT_BYTES)} bytes).`,
      '',
      'TYPE       LISTED  RETRIEVED  ANALYSED',
      'ApexClass  1       1          1',
      '',
      'SEVERITY  CODE            WHAT',
      NO_COMMIT,
      '',
      ...ONE_CLASS_ANALYSED,
      '',
    ]);
    expect(taken.code).toBe(0);

    const shown = await orglens(dir, ['coverage', 'work']);
    const lines = shown.stdout.split('\n');
    expect(lines[0]).toMatch(
      /^Snapshot #1 of "work", taken \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z, is complete: 1 component in 2 files \(198 bytes\)\.$/,
    );
    expect(lines.slice(1)).toEqual(taken.stdout.split('\n').slice(1));
    expect(shown).toMatchObject({ code: 0, stderr: '' });

    const status = await orglens(dir, ['status']);
    expect(status.stdout).toMatch(/^work +git +1 +#1 complete, finished /m);
  });

  it('says in the line of the type that holds the custom labels what it is, and keeps the name of the type in JSON', async () => {
    // One component holds every label, and each label is a component of another type.
    const dir = projectWorkspace({
      'force-app/main/default/labels/CustomLabels.labels-meta.xml':
        '<?xml version="1.0" encoding="UTF-8"?>\n<CustomLabels xmlns="http://soap.sforce.com/2006/04/metadata">\n    <labels>\n        <fullName>Greeting</fullName>\n        <language>en_US</language>\n        <protected>false</protected>\n        <shortDescription>Greeting</shortDescription>\n        <value>Hello</value>\n    </labels>\n</CustomLabels>\n',
    });
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken).toMatchObject({ code: 0, stderr: '' });
    const table = [
      'TYPE                             LISTED  RETRIEVED  ANALYSED',
      'ApexClass                        1       1          1',
      'CustomLabel                      1       1          0',
      'CustomLabels (holds the labels)  1       1          0',
    ];
    expect(taken.stdout.split('\n').slice(2, 6)).toEqual(table);
    expect((await orglens(dir, ['coverage', 'work'])).stdout.split('\n').slice(2, 6)).toEqual(table);
    const { data } = await orglensJson(dir, ['coverage', 'work']);
    expect((data as { types: { type: string }[] }).types.map(({ type }) => type)).toEqual([
      'ApexClass',
      'CustomLabel',
      'CustomLabels',
    ]);
  });

  it('names the commit a snapshot holds', async () => {
    const dir = projectWorkspace({ '.gitignore': '.orglens/\n' });
    const commit = commitAll(dir);
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken.stdout).toBe(
      [
        `Snapshot #1 of "work" is complete: 1 component in 2 files (198 bytes), commit ${commit.slice(0, 10)}.`,
        '',
        'TYPE       LISTED  RETRIEVED  ANALYSED',
        'ApexClass  1       1          1',
        '',
        ...ONE_CLASS_ANALYSED,
        '',
      ].join('\n'),
    );
    expect((await orglensJson(dir, ['coverage', 'work'])).data).toMatchObject({ snapshot: { commit }, issues: [] });
  });

  it('reads a repository at another commit with --ref, and refuses it for an org and for a commit Git does not know', async () => {
    const dir = projectWorkspace({ '.gitignore': '.orglens/\n' });
    const first = commitAll(dir);
    writeFileSync(join(dir, 'force-app/main/default/classes/Greeter.cls'), 'public class Greeter { Integer count; }\n');
    const second = commitAll(dir);
    // The older commit, whatever is checked out, as a snapshot like any other, which is the latest afterwards.
    const older = await orglensJson(dir, ['snapshot', 'work', '--ref', first.slice(0, 12)]);
    expect(older).toMatchObject({ code: 0, data: { snapshot: { id: 1, commit: first } } });
    expect((await orglens(dir, ['status'])).stdout).toMatch(/^work +git +1 +#1 complete, finished /m);
    const head = await orglensJson(dir, ['snapshot', 'work']);
    expect(head).toMatchObject({ code: 0, data: { snapshot: { id: 2, commit: second } } });
    const compared = await orglensJson(dir, ['compare', 'work@1', 'work@2']);
    expect(compared.data).toMatchObject({ components: [{ key: 'ApexClass:greeter', change: 'changed' }] });
    // Nothing in the repository changed.
    expect(readFileSync(join(dir, 'force-app/main/default/classes/Greeter.cls'), 'utf8')).toContain('count');

    const org = await orglensJson(dir, ['snapshot', 'prod', '--ref', 'main']);
    expect(org).toMatchObject({ code: 2, error: { code: 'SOURCE_INVALID' } });
    const unknown = await orglensJson(dir, ['snapshot', 'work', '--ref', 'no-such-branch']);
    expect(unknown).toMatchObject({
      code: 1,
      error: { code: 'SOURCE_READ_FAILED', details: { reason: 'REF_NOT_FOUND', ref: 'no-such-branch' } },
    });
    const empty = await orglensJson(dir, ['snapshot', 'work', '--ref', ' ']);
    expect(empty).toMatchObject({ code: 2, error: { code: 'USAGE' } });
    expect(empty.error?.message).toContain('--ref names a branch, tag or commit, and is empty here.');
  });

  it('reads with --ref in place of the ref a source declares, and refuses --ref for a sandbox', async () => {
    const dir = projectWorkspace({ '.gitignore': '.orglens/\n' });
    const first = commitAll(dir);
    writeFileSync(join(dir, 'force-app/main/default/classes/Greeter.cls'), 'public class Greeter { Integer count; }\n');
    const second = commitAll(dir);
    writeFileSync(
      join(dir, 'orglens.toml'),
      `schema_version = 1\n[sources.release]\nkind = "git"\nref = "${first}"\n` +
        '[sources.prod]\nkind = "org"\n[sources.uat]\nkind = "sandbox"\nsandbox_of = "prod"\n',
    );
    // The source reads the first commit, and --ref reads the second in its place.
    const declared = await orglensJson(dir, ['snapshot', 'release']);
    expect(declared).toMatchObject({ code: 0, data: { snapshot: { commit: first } } });
    const instead = await orglensJson(dir, ['snapshot', 'release', '--ref', second]);
    expect(instead).toMatchObject({ code: 0, data: { snapshot: { commit: second } } });
    const sandbox = await orglensJson(dir, ['snapshot', 'uat', '--ref', 'main']);
    expect(sandbox).toMatchObject({ code: 2, error: { code: 'SOURCE_INVALID', details: { source: 'uat' } } });
  });

  it('takes a snapshot of a folder on a machine without Git, and says that a commit needs it', async () => {
    const dir = projectWorkspace({
      'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n[sources.main]\nkind = "git"\nref = "main"\n',
    });
    commitAll(dir);
    const taken = await withoutGit(dirs.next(), () => orglens(dir, ['snapshot', 'work']));
    expect(taken).toMatchObject({ code: 0, stderr: '' });
    expect(taken.stdout).toContain('Snapshot #1 of "work" is complete: 1 component in 2 files');
    expect(taken.stdout).toContain('COMMIT_UNKNOWN  The snapshot names no commit: no "git" program was found.');

    const byName = await withoutGit(dirs.next(), () => orglensJson(dir, ['snapshot', 'main']));
    expect(byName).toMatchObject({
      code: 1,
      error: { code: 'SOURCE_READ_FAILED', details: { reason: 'GIT_NOT_INSTALLED' } },
    });
    expect(byName.error?.message).toBe('Git is needed to read "main", and no "git" program was found.');
  });

  it('writes the report as JSON that matches the schema, the same from both commands', async () => {
    const dir = projectWorkspace();
    const taken = await orglensJson(dir, ['snapshot', 'work']);
    expect(taken).toMatchObject({ code: 0, command: 'snapshot', ok: true, warnings: [], error: null });
    expect(taken.data).toEqual({
      snapshot: {
        id: 1,
        source: 'work',
        kind: 'git',
        status: 'complete',
        startedAt: expect.stringMatching(/Z$/) as string,
        finishedAt: expect.stringMatching(/Z$/) as string,
        engineVersion: expect.any(String) as string,
        apiVersion: null,
        commit: null,
        files: 2,
        bytes: PROJECT_BYTES,
        refreshedFrom: null,
        takenOver: 0,
      },
      types: [{ type: 'ApexClass', listed: 1, retrieved: 1, analysed: 1, listing: 'ok', note: null, packaged: 0 }],
      analysis: {
        engineVersion: engineVersion(),
        analysedAt: expect.stringMatching(/Z$/) as string,
        components: 1,
        references: 0,
        complete: true,
        definitionsFrom: null,
        origins: [
          { ...NONE_FOUND, origin: 'parser:xml', texts: null },
          { ...NONE_FOUND, origin: 'parser:formula', texts: null },
          { ...NONE_FOUND, origin: 'parser:flow', texts: null },
          // The reader of Apex counts the names in texts, of which the class has none.
          {
            ...NONE_FOUND,
            origin: 'parser:apex',
            components: 1,
            texts: { written: 0, metadata: 0, built: 0, possible: 0, pathsNotFollowed: 0 },
          },
          { ...NONE_FOUND, origin: 'parser:javascript', texts: null },
          { ...NONE_FOUND, origin: 'parser:markup', texts: null },
        ],
      },
      crossCheck: null,
      descriptions: null,
      outOfReach: { hiddenCode: [], unknownTypes: [] },
      issues: [
        {
          stage: 'read',
          severity: 'info',
          code: 'COMMIT_UNKNOWN',
          message: expect.any(String) as string,
          component: null,
          details: { reason: 'NOT_A_REPOSITORY' },
        },
      ],
      // A snapshot was taken: the workspace held none of the source (decision record 0215).
      unchanged: false,
    });
    // `coverage` shows the same report. Only `snapshot` says whether it took a snapshot.
    const shown = await orglensJson(dir, ['coverage', 'work', '--snapshot', '1']);
    expect(shown).toMatchObject({ code: 0, command: 'coverage', ok: true });
    expect(shown.data).toEqual({ ...(taken.data as object), unchanged: undefined });
    expect(shown.data).not.toHaveProperty('unchanged');
  });

  it('lists each component that two folders define, with every path and the one that is read (record 0214)', async () => {
    const dir = projectWorkspace({
      'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }, { "path": "kiln" }] }\n',
      'kiln/main/default/classes/Greeter.cls': 'public class Greeter { /* the copy */ }\n',
      'kiln/main/default/classes/Greeter.cls-meta.xml':
        PROJECT['force-app/main/default/classes/Greeter.cls-meta.xml'] ?? '',
    });
    const block = [
      '',
      '1 component is defined in more than one place. OrgLens reads the definition whose path sorts first, marked "yes":',
      'TYPE       NAME     READ  PATH',
      'ApexClass  Greeter  yes   force-app/main/default/classes/Greeter.cls-meta.xml',
      '                    no    kiln/main/default/classes/Greeter.cls-meta.xml',
    ];
    const blockIn = (stdout: string): string[] => {
      const lines = stdout.split('\n');
      const at = lines.indexOf(block[1] ?? '');
      return lines.slice(at - 1, at + block.length - 1);
    };
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken).toMatchObject({ code: 0, stderr: '' });
    expect(blockIn(taken.stdout)).toEqual(block);
    // After the table of the issues, before the analysis.
    const lines = taken.stdout.split('\n');
    expect(lines.findIndex((line) => line.startsWith('SEVERITY'))).toBeLessThan(lines.indexOf(block[1] ?? ''));
    expect(lines.findIndex((line) => line.startsWith('Analysed by'))).toBeGreaterThan(lines.indexOf(block[1] ?? ''));

    expect(blockIn((await orglens(dir, ['coverage', 'work'])).stdout)).toEqual(block);
    expect(blockIn((await orglens(dir, ['source', 'check', 'work'])).stdout)).toEqual(block);
    const json = await orglensJson(dir, ['coverage', 'work']);
    expect(
      (json.data as { issues: { code: string; details: unknown }[] }).issues.find(
        (issue) => issue.code === 'COMPONENT_DEFINED_TWICE',
      )?.details,
    ).toEqual({
      count: 1,
      components: [
        {
          type: 'ApexClass',
          fullName: 'Greeter',
          read: 'force-app/main/default/classes/Greeter.cls-meta.xml',
          paths: [
            'force-app/main/default/classes/Greeter.cls-meta.xml',
            'kiln/main/default/classes/Greeter.cls-meta.xml',
          ],
        },
      ],
    });
  });

  it('ends with 5 for a snapshot that is partial, keeps it, and shows it with 0', async () => {
    const dir = projectWorkspace({
      'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }, { "path": "gone" }] }\n',
      'force-app/main/default/classes/notes.txt': 'not metadata',
    });
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken.stdout.split('\n')).toEqual([
      'Snapshot #1 of "work" is partial, something is missing: 1 component in 2 files (198 bytes).',
      '',
      'TYPE       LISTED  RETRIEVED  ANALYSED',
      'ApexClass  1       1          1',
      '',
      'SEVERITY  CODE                WHAT',
      'error     FOLDER_MISSING      1 folder of the source does not exist, or is a link, a submodule or a file: gone.',
      'warning   FILES_NOT_METADATA  1 file is not part of a metadata component and not in the snapshot.',
      NO_COMMIT.replace('COMMIT_UNKNOWN  ', 'COMMIT_UNKNOWN      '),
      '',
      ...ONE_CLASS_ANALYSED,
      '',
    ]);
    expect(taken).toMatchObject({ code: 5, stderr: '' });

    // The same command again, as JSON. Nothing changed, so no snapshot is taken: snapshot 1 is analysed again and
    // shown (decision record 0215). The result is there: `ok` is true, and the exit code says that it is incomplete.
    const again = await orglensJson(dir, ['snapshot', 'work']);
    expect(again).toMatchObject({
      code: 5,
      ok: true,
      error: null,
      data: { snapshot: { id: 1, status: 'partial' }, unchanged: true },
    });
    expect((again.data as { issues: unknown[] }).issues).toContainEqual({
      stage: 'read',
      severity: 'warning',
      code: 'FILES_NOT_METADATA',
      message: '1 file is not part of a metadata component and not in the snapshot.',
      component: null,
      details: { count: 1, paths: ['force-app/main/default/classes/notes.txt'] },
    });
    // In text, a line before the report says so.
    const text = await orglens(dir, ['snapshot', 'work']);
    expect(text).toMatchObject({ code: 5, stderr: '' });
    expect(text.stdout.split('\n')).toEqual([
      'Nothing changed since snapshot #1: the source holds the same commit, files and issues, so no new snapshot was taken. Snapshot #1 was analysed again. --full takes a new one.',
      ...taken.stdout.split('\n'),
    ]);

    // `--full` takes a new snapshot all the same.
    const full = await orglensJson(dir, ['snapshot', 'work', '--full']);
    expect(full).toMatchObject({ code: 5, data: { snapshot: { id: 2, status: 'partial' }, unchanged: false } });

    // Reading a report is not a failure, whatever the report says.
    const shown = await orglensJson(dir, ['coverage', 'work']);
    expect(shown).toMatchObject({ code: 0, ok: true, data: { snapshot: { id: 2, status: 'partial' } } });
    expect((await orglensJson(dir, ['coverage', 'work', '--snapshot', '1'])).data).toMatchObject({
      snapshot: { id: 1 },
    });
  });

  it('says what stands in the way: no such source, no snapshot, no project, no login', async () => {
    const dir = projectWorkspace();
    expect(await orglens(dir, ['snapshot', 'nowhere'])).toMatchObject({
      code: 2,
      stdout: '',
      stderr:
        'error: No source "nowhere" is declared in orglens.toml.\nhint: See the sources with: orglens source list\n',
    });
    expect((await orglensJson(dir, ['coverage', 'nowhere'])).error?.code).toBe('SOURCE_NOT_FOUND');

    expect(await orglens(dir, ['coverage', 'work'])).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: There is no snapshot of the source "work" yet.\nhint: Take one with: orglens snapshot work\n',
    });
    // Asking for a report creates nothing.
    expect(existsSync(join(dir, '.orglens'))).toBe(false);

    // An org is read only with a login, and the login is looked for before anything is created.
    const org = await orglensJson(dir, ['snapshot', 'prod']);
    expect(org).toMatchObject({
      code: 4,
      command: 'snapshot',
      ok: false,
      data: null,
      error: { code: 'LOGIN_FAILED', details: { reason: 'NO_LOGIN', source: 'prod' } },
    });
    expect(existsSync(join(dir, '.orglens'))).toBe(false);

    await orglens(dir, ['snapshot', 'work']);
    const missing = await orglensJson(dir, ['coverage', 'work', '--snapshot', '2']);
    expect(missing).toMatchObject({
      code: 2,
      error: { code: 'SNAPSHOT_NOT_FOUND', details: { source: 'work', snapshot: 2 } },
    });

    rmSync(join(dir, 'sfdx-project.json'));
    const unreadable = await orglensJson(dir, ['snapshot', 'work']);
    expect(unreadable).toMatchObject({
      code: 1,
      error: { code: 'SOURCE_READ_FAILED', details: { reason: 'PROJECT_FILE_MISSING' } },
    });
    expect(unreadable.error?.hint).not.toBeNull();
    // The snapshot that was taken is still the latest.
    expect((await orglensJson(dir, ['coverage', 'work'])).data).toMatchObject({ snapshot: { id: 1 } });
  });

  it.each(['0', '-1', '1.5', '01', 'latest', '1e3', '9999999999999999', ''])(
    'rejects "%s" as the number of a snapshot, before anything is read',
    async (value) => {
      // Not a workspace: the option is looked at first.
      const run = await orglensJson(dirs.next(), ['coverage', 'work', `--snapshot=${value}`]);
      expect(run).toMatchObject({ code: 2, command: 'coverage', ok: false, error: { code: 'USAGE' } });
      expect(run.error?.message).toContain('--snapshot');
    },
  );

  it('needs the name of a source, and a workspace', async () => {
    for (const command of ['snapshot', 'analyse', 'coverage']) {
      const bare = await orglens(dirs.next(), [command]);
      expect(bare).toMatchObject({ code: 2, stdout: '' });
      expect(bare.stderr).toMatch(/^error: missing required argument 'source'/);
      expect((await orglensJson(dirs.next(), [command, 'work'])).error?.code).toBe('WORKSPACE_NOT_FOUND');
    }
  });
});

/** An object with a number and a formula that reads the number, and goes through a lookup that no file defines. */
const OBJECTS = 'force-app/main/default/objects/Parcel__c';
const metadata = (type: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;
const PARCEL: Readonly<Record<string, string>> = {
  [`${OBJECTS}/Parcel__c.object-meta.xml`]: metadata(
    'CustomObject',
    '    <deploymentStatus>Deployed</deploymentStatus>\n    <label>Parcel</label>\n    <nameField>\n        <label>Parcel Name</label>\n        <type>Text</type>\n    </nameField>\n    <pluralLabel>Parcels</pluralLabel>\n    <sharingModel>ReadWrite</sharingModel>\n',
  ),
  [`${OBJECTS}/fields/Weight__c.field-meta.xml`]: metadata(
    'CustomField',
    '    <fullName>Weight__c</fullName>\n    <label>Weight</label>\n    <precision>8</precision>\n    <scale>2</scale>\n    <type>Number</type>\n',
  ),
  [`${OBJECTS}/fields/Heavy__c.field-meta.xml`]: metadata(
    'CustomField',
    '    <fullName>Heavy__c</fullName>\n    <formula>Weight__c &gt; 100 &amp;&amp; Sender__r.Name != &quot;&quot;</formula>\n    <label>Heavy</label>\n    <type>Checkbox</type>\n',
  ),
};
const NOT_FOLLOWED = `warning   PATH_NOT_FOLLOWED  1      ${OBJECTS}/fields/Heavy__c.field-meta.xml, line 4: it is not known which object "Sender__r" leads to, so "Name" after it was not followed.`;

describe('orglens snapshots list', () => {
  /** The cells of each line of a table, with each time written as `TIME`. */
  const cells = (text: string): string[][] =>
    text
      .replaceAll(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, 'TIME')
      .split('\n')
      .map((line) => line.split(/ {2,}/));

  const LATEST_LINE =
    'A command reads the latest snapshot of a source where no number is given. --snapshot <number>, or <source>@<number> for compare, names another.';

  it('says that no snapshot was taken, also where the workspace has no database', async () => {
    const dir = projectWorkspace();
    expect(await orglens(dir, ['snapshots', 'list'])).toEqual({
      code: 0,
      stderr: '',
      stdout: 'No snapshot has been taken yet. Take one with "orglens snapshot <source>".\n',
    });
    expect(existsSync(join(dir, '.orglens', 'orglens.db'))).toBe(false);
    expect((await orglens(dir, ['snapshots', 'list', 'work'])).stdout).toBe(
      'There is no snapshot of the source "work" yet. Take one with "orglens snapshot work".\n',
    );
    expect(await orglensJson(dir, ['snapshots', 'list'])).toMatchObject({
      code: 0,
      command: 'snapshots list',
      data: { snapshots: [] },
    });
    expect(await orglensJson(dir, ['snapshots', 'list', 'nowhere'])).toMatchObject({
      code: 2,
      error: { code: 'SOURCE_NOT_FOUND' },
    });
  });

  it('lists every snapshot with its source, its status, its analysis and its commit, and marks the latest', async () => {
    const dir = projectWorkspace({ '.gitignore': '.orglens/\n' });
    const commit = commitAll(dir);
    expect((await orglens(dir, ['snapshot', 'work'])).code).toBe(0);
    writeFileSync(join(dir, 'force-app/main/default/classes/Greeter.cls'), 'public class Greeter { Integer count; }\n');
    expect((await orglens(dir, ['snapshot', 'work'])).code).toBe(0);

    const run = await orglens(dir, ['snapshots', 'list']);
    expect(run).toMatchObject({ code: 0, stderr: '' });
    const analysed = `by engine ${engineVersion()}`;
    expect(cells(run.stdout)).toEqual([
      ['SNAPSHOT', 'SOURCE', 'KIND', 'STATUS', 'ENDED', 'ANALYSED', 'READ FROM'],
      ['#1', 'work', 'git', 'complete', 'TIME', analysed, `commit ${commit.slice(0, 10)}`],
      ['#2', 'work', 'git', 'complete, latest', 'TIME', analysed, 'working tree'],
      [''],
      [LATEST_LINE],
      [''],
    ]);
    // The columns line up: the last cell of each row starts where its heading does.
    const lines = run.stdout.split('\n');
    const column = lines[0]?.indexOf('READ FROM');
    for (const line of lines.slice(1, 3)) expect(line.lastIndexOf(line.split(/ {2,}/).at(-1) ?? '')).toBe(column);
    expect((await orglens(dir, ['snapshots', 'list', 'work'])).stdout).toBe(run.stdout);

    const json = await orglensJson(dir, ['snapshots', 'list']);
    expect(json).toMatchObject({ code: 0, command: 'snapshots list', ok: true, error: null });
    const { snapshots } = json.data as { snapshots: Record<string, unknown>[] };
    expect(snapshots[0]).toEqual({
      id: 1,
      source: 'work',
      kind: 'git',
      declared: true,
      status: 'complete',
      startedAt: expect.any(String) as string,
      finishedAt: expect.any(String) as string,
      engineVersion: engineVersion(),
      apiVersion: null,
      orgId: null,
      commit,
      refreshedFrom: null,
      latest: false,
      analysis: {
        engineVersion: engineVersion(),
        analysedAt: expect.any(String) as string,
        components: 1,
        references: 0,
      },
    });
    expect(snapshots[1]).toMatchObject({ id: 2, commit: null, latest: true });
  });

  it('lists the snapshots of a source that is no longer declared, and says so', async () => {
    const dir = projectWorkspace();
    expect((await orglens(dir, ['snapshot', 'work'])).code).toBe(0);
    expect((await orglens(dir, ['source', 'remove', 'work'])).code).toBe(0);
    const run = await orglens(dir, ['snapshots', 'list']);
    expect(cells(run.stdout).slice(1)).toEqual([
      ['#1', 'work', 'git', 'complete, latest', 'TIME', `by engine ${engineVersion()}`, 'working tree'],
      [''],
      ['The source "work" is no longer declared in orglens.toml. Its snapshots stay in the database.'],
      [LATEST_LINE],
      [''],
    ]);
    expect(await orglensJson(dir, ['snapshots', 'list'])).toMatchObject({
      data: { snapshots: [{ id: 1, source: 'work', declared: false }] },
    });
    expect((await orglens(dir, ['snapshots', 'list', 'work'])).stdout).toBe(run.stdout);
    expect(await orglensJson(dir, ['coverage', 'work'])).toMatchObject({
      code: 2,
      error: { code: 'SOURCE_NOT_FOUND' },
    });
  });

  it('names the list where `snapshot list` finds no source named "list"', async () => {
    const dir = projectWorkspace();
    expect(await orglensJson(dir, ['snapshot', 'list'])).toMatchObject({
      code: 2,
      error: {
        code: 'SOURCE_NOT_FOUND',
        message: 'No source "list" is declared in orglens.toml.',
        hint: 'To list the snapshots that were taken, run: orglens snapshots list',
        details: { source: 'list' },
      },
    });
    // Any other name keeps its hint.
    expect(await orglensJson(dir, ['snapshot', 'nowhere'])).toMatchObject({
      error: { code: 'SOURCE_NOT_FOUND', hint: 'See the sources with: orglens source list' },
    });
  });
});

describe('orglens analyse', () => {
  it('shows what the analysis of a snapshot found, and analyses the snapshot again from its files', async () => {
    const dir = projectWorkspace(PARCEL);
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken.stdout.split('\n').slice(1)).toEqual([
      '',
      'TYPE          LISTED  RETRIEVED  ANALYSED',
      'ApexClass     1       1          1',
      'CustomField   2       2          2',
      'CustomObject  1       1          1',
      '',
      'SEVERITY  CODE            WHAT',
      NO_COMMIT,
      '',
      `Analysed by engine ${engineVersion()}: 4 components, 2 references.`,
      '',
      'ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ',
      'parser:xml         3           0           0             0                   0',
      'parser:formula     1           2           1             1                   0',
      'parser:flow        0           0           0             0                   0',
      'parser:apex        1           0           0             0                   0',
      'parser:javascript  0           0           0             0                   0',
      'parser:markup      0           0           0             0                   0',
      '',
      'SEVERITY  CODE               COUNT  THE FIRST',
      NOT_FOLLOWED,
      '',
    ]);
    // A name that was not followed is a warning: the analysis is complete in what it reads.
    expect(taken).toMatchObject({ code: 0, stderr: '' });

    // The source is not read again: the files on disk are gone, and the analysis is the same.
    rmSync(join(dir, 'force-app'), { recursive: true });
    const again = await orglens(dir, ['analyse', 'work']);
    expect(again).toMatchObject({ code: 0, stderr: '' });
    const lines = again.stdout.split('\n');
    expect(lines[0]).toMatch(
      /^Snapshot #1 of "work" was analysed from the files it holds\. It is complete: 4 components in 5 files \(.+\)\.$/,
    );
    expect(lines.slice(1)).toEqual(taken.stdout.split('\n').slice(1));

    const json = await orglensJson(dir, ['analyse', 'work', '--snapshot', '1']);
    expect(json).toMatchObject({ code: 0, command: 'analyse', ok: true, warnings: [], error: null });
    expect(json.data).toMatchObject({
      snapshot: { id: 1, status: 'complete' },
      analysis: {
        components: 4,
        references: 2,
        complete: true,
        origins: [
          { origin: 'parser:xml', components: 3, failedFiles: 0, references: 0, unresolved: 0, pathsNotFollowed: 0 },
          {
            origin: 'parser:formula',
            components: 1,
            failedFiles: 0,
            references: 2,
            unresolved: 1,
            pathsNotFollowed: 1,
          },
          { origin: 'parser:flow', components: 0, failedFiles: 0, references: 0, unresolved: 0, pathsNotFollowed: 0 },
          { origin: 'parser:apex', components: 1, failedFiles: 0, references: 0, unresolved: 0, pathsNotFollowed: 0 },
          { origin: 'parser:javascript', ...NONE_FOUND },
          { origin: 'parser:markup', ...NONE_FOUND },
        ],
      },
    });
    expect((json.data as { issues: unknown[] }).issues.at(-1)).toMatchObject({
      stage: 'analysis',
      severity: 'warning',
      code: 'PATH_NOT_FOLLOWED',
      component: 'CustomField:parcel__c.heavy__c',
    });
    const shown = await orglensJson(dir, ['coverage', 'work']);
    expect(shown.data).toEqual(json.data);
  });

  it('ends with 5 when the analysis is incomplete, from snapshot and from analyse, and shows it with 0', async () => {
    const weight = `${OBJECTS}/fields/Weight__c.field-meta.xml`;
    const dir = projectWorkspace({ ...PARCEL, [weight]: '<CustomField xmlns="x"><label>Weight' });
    const taken = await orglens(dir, ['snapshot', 'work']);
    const lines = taken.stdout.split('\n');
    // Everything was read, so the snapshot is complete. One file was not understood, so its analysis is not.
    expect(lines[0]).toMatch(/^Snapshot #1 of "work" is complete: 4 components in 5 files/);
    expect(lines.slice(1, 6)).toEqual([
      '',
      'TYPE          LISTED  RETRIEVED  ANALYSED',
      'ApexClass     1       1          1',
      'CustomField   2       2          1',
      'CustomObject  1       1          1',
    ]);
    expect(lines.slice(9)).toEqual([
      '',
      `Analysed by engine ${engineVersion()}: 4 components, 2 references. The analysis is incomplete: the errors below say what was not analysed.`,
      '',
      'ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ',
      'parser:xml         2           0           0             0                   1',
      'parser:formula     1           2           1             1                   0',
      'parser:flow        0           0           0             0                   0',
      'parser:apex        1           0           0             0                   0',
      'parser:javascript  0           0           0             0                   0',
      'parser:markup      0           0           0             0                   0',
      '',
      'SEVERITY  CODE               COUNT  THE FIRST',
      `error     XML_MALFORMED      1      ${weight}: The file ends before the element "label" is closed.`,
      NOT_FOLLOWED,
      '',
    ]);
    expect(taken).toMatchObject({ code: 5, stderr: '' });

    const again = await orglensJson(dir, ['analyse', 'work']);
    expect(again).toMatchObject({
      code: 5,
      ok: true,
      error: null,
      data: { snapshot: { id: 1, status: 'complete' }, analysis: { complete: false } },
    });
    // Reading a report is not a failure, whatever the report says.
    const shown = await orglensJson(dir, ['coverage', 'work']);
    expect(shown).toMatchObject({ code: 0, ok: true });
    expect(shown.data).toEqual(again.data);
  });

  it('says how the names in the texts of Apex were found, and where a part of a text is not known', async () => {
    const greeter = [
      'public class Greeter {',
      '    Object m(Parcel__c p, String any) {',
      "        p.get('Weight__c');",
      '        Database.query(any);',
      "        return Database.query('SELECT ' + any + ' FROM Parcel__c');",
      '    }',
      '}',
      '',
    ].join('\n');
    const dir = projectWorkspace({ ...PARCEL, 'force-app/main/default/classes/Greeter.cls': greeter });
    const taken = await orglens(dir, ['snapshot', 'work']);
    expect(taken.stdout.split('\n').slice(9)).toEqual([
      '',
      `Analysed by engine ${engineVersion()}: 5 components, 6 references.`,
      '',
      'ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ',
      'parser:xml         3           0           0             0                   0',
      'parser:formula     1           2           1             1                   0',
      'parser:flow        0           0           0             0                   0',
      'parser:apex        2           4           0             1                   0',
      'parser:javascript  0           0           0             0                   0',
      'parser:markup      0           0           0             0                   0',
      // The field of `get` is written as one literal, and the object of the query is in a text the code builds. The
      // field of the query is a possible reference, and the text of the other query is not known at all.
      'Names in texts of parser:apex: 1 written as one literal, 0 held by metadata, 1 in a text the code builds. Where a part of a text is not known: 1 possible reference, 1 path not followed.',
      '',
      'SEVERITY  CODE               COUNT  THE FIRST',
      'warning   PATH_NOT_FOLLOWED  2      force-app/main/default/classes/Greeter.cls, line 4: the text of the query is not known here, so what it reads was not followed.',
      '',
    ]);
    expect(taken).toMatchObject({ code: 0, stderr: '' });
    const json = await orglensJson(dir, ['coverage', 'work']);
    expect(
      (json.data as { analysis: { origins: { texts: unknown }[] } }).analysis.origins.map((one) => one.texts),
    ).toEqual([null, null, null, { written: 1, metadata: 0, built: 1, possible: 1, pathsNotFollowed: 1 }, null, null]);
  });

  it('says what stands in the way: no such source, no snapshot, no such number', async () => {
    const dir = projectWorkspace();
    expect(await orglens(dir, ['analyse', 'nowhere'])).toMatchObject({
      code: 2,
      stdout: '',
      stderr:
        'error: No source "nowhere" is declared in orglens.toml.\nhint: See the sources with: orglens source list\n',
    });
    expect(await orglens(dir, ['analyse', 'work'])).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: There is no snapshot of the source "work" yet.\nhint: Take one with: orglens snapshot work\n',
    });
    // Asking for an analysis of nothing creates nothing.
    expect(existsSync(join(dir, '.orglens'))).toBe(false);

    await orglens(dir, ['snapshot', 'work']);
    expect(await orglensJson(dir, ['analyse', 'work', '--snapshot', '2'])).toMatchObject({
      code: 2,
      command: 'analyse',
      error: { code: 'SNAPSHOT_NOT_FOUND', details: { source: 'work', snapshot: 2 } },
    });
    const usage = await orglensJson(dir, ['analyse', 'work', '--snapshot=latest']);
    expect(usage).toMatchObject({ code: 2, command: 'analyse', ok: false, error: { code: 'USAGE' } });
    expect(usage.error?.message).toBe('--snapshot takes the number of a snapshot, and "latest" is not one.');
  });
});

describe('orglens doctor', () => {
  it('reports every check and exits with 0 when none failed', async () => {
    const dir = await workspace();
    const run = await orglens(dir, ['doctor']);
    expect(run.code).toBe(0);
    expect(run.stderr).toBe('');
    const lines = run.stdout.trimEnd().split('\n');
    expect(lines[0]).toMatch(/^OrgLens engine \d+\.\d+\.\d+/);
    expect(lines[2]).toMatch(/^STATUS +CHECK +FINDING$/);
    expect(lines.slice(3, 11).map((line) => line.split(/ +/).slice(0, 2))).toEqual([
      ['ok', 'node'],
      ['ok', 'sqlite'],
      ['ok', 'sqlite-fallback'],
      ['ok', 'git'],
      ['ok', 'workspace'],
      ['ok', 'config'],
      ['ok', 'store'],
      ['ok', 'logins'],
    ]);
    expect(lines.at(-1)).toBe('OrgLens can run here.');
  });

  it('works without a workspace', async () => {
    const run = await orglens(dirs.next(), ['doctor']);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain('skipped  workspace');
    const json = await orglensJson(dirs.next(), ['doctor']);
    expect(json).toMatchObject({ code: 0, command: 'doctor', ok: true, data: { ok: true } });
  });

  it('says how many checks deserve a look', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n');
    const run = await orglens(dir, ['doctor']);
    expect(run.code).toBe(0);
    expect(run.stdout.trimEnd().split('\n').at(-1)).toBe('OrgLens can run here. 1 check deserves a look.');
  });

  it('exits with 1 when a check failed, and still gives the whole report', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 7\n');
    const run = await orglens(dir, ['doctor']);
    expect(run.code).toBe(1);
    expect(run.stderr).toBe('');
    expect(run.stdout).toMatch(/\nfailed +config +1 problem in the configuration\. First: orglens\.toml:1:1: /);
    expect(run.stdout.trimEnd().split('\n').at(-1)).toBe('1 check failed.');

    const json = await orglensJson(dir, ['doctor']);
    expect(json).toMatchObject({ code: 1, ok: true, error: null, data: { ok: false } });
  });
});

describe('the --json contract', () => {
  it('reports what the argument parser rejects as an envelope', async () => {
    const dir = dirs.next();
    const unknown = await orglensJson(dir, ['statu']);
    expect(unknown).toMatchObject({ code: 2, command: null, ok: false, data: null });
    expect(unknown.error).toMatchObject({ code: 'USAGE', message: "unknown command 'statu'\n(Did you mean status?)" });
    expect((await orglensJson(dir, ['source', 'add', 'x'])).error?.message).toBe(
      "required option '--kind <kind>' not specified",
    );
    expect((await orglensJson(dir, ['source', 'add', 'x', '--kind', 'file'])).error?.code).toBe('USAGE');
    expect((await orglensJson(dir, ['source'])).error).toEqual({
      code: 'USAGE',
      message: 'The command is not complete.',
      hint: 'Add --help to see the commands.',
      details: {},
    });
  });

  it('writes the same rejection as text without --json', async () => {
    const run = await orglens(dirs.next(), ['source', 'remove']);
    expect(run).toEqual({ code: 2, stdout: '', stderr: "error: missing required argument 'name'\n" });
    const group = await orglens(dirs.next(), ['source']);
    expect(group.code).toBe(2);
    expect(group.stdout).toBe('');
    expect(group.stderr).toContain('Usage: orglens source');
  });

  it('accepts --json before and after the command, and not after "--"', async () => {
    const dir = await workspace();
    const before = await orglens(dir, ['--json', 'source', 'list']);
    expect(JSON.parse(before.stdout)).toMatchObject({ command: 'source list', ok: true });
    const literal = await orglens(dir, ['source', 'remove', '--', '--json']);
    expect(literal.stdout).toBe('');
    expect(literal.stderr).toMatch(/^error: /);
    // What the argument parser rejects is reported as text too: nothing asked for JSON.
    const rejected = await orglens(dir, ['source', 'remove', '--', '--json', 'more']);
    expect(rejected).toMatchObject({ code: 2, stdout: '' });
    expect(rejected.stderr).toMatch(/^error: too many arguments/);
  });

  it('has an exit code for every error code, and the schema lists the same codes', () => {
    const inSchema = (outputSchema['$defs'] as { error: { properties: { code: { enum: string[] } } } }).error.properties
      .code.enum;
    expect([...inSchema].sort()).toEqual([...Object.keys(ERROR_CODES), 'USAGE'].sort());
    expect(EXIT).toEqual({ ok: 0, failure: 1, usage: 2, gate: 3, connection: 4, partial: 5 });
  });

  it('ends with the documented exit code for every error code', () => {
    // The table of docs/cli.md, written out once more: what the user did wrong is 2, a problem with a login is 4,
    // what failed is 1.
    const usage: readonly ErrorCode[] = [
      'KEY_INVALID',
      'CONFIG_INVALID',
      'CONFIG_NOT_EDITABLE',
      'WORKSPACE_NOT_FOUND',
      'WORKSPACE_EXISTS',
      'SOURCE_NOT_FOUND',
      'SOURCE_EXISTS',
      'SOURCE_INVALID',
      'SOURCE_IN_USE',
      'SNAPSHOT_NOT_FOUND',
      'SNAPSHOT_IN_USE',
      'COMPONENT_NOT_FOUND',
      'COMPONENT_AMBIGUOUS',
      'CHANGE_INVALID',
      'ACCESS_NOT_GRANTED',
      'SECTION_UNKNOWN',
      'TYPE_UNKNOWN',
    ];
    const connection: readonly ErrorCode[] = ['LOGIN_FAILED', 'ORG_MISMATCH'];
    const silent = createWriter({ stdout: () => undefined, stderr: () => undefined, cwd: '', env: {} }, true);
    for (const code of Object.keys(ERROR_CODES) as ErrorCode[]) {
      const expected = usage.includes(code) ? 2 : connection.includes(code) ? 4 : 1;
      expect(silent.fail('status', new EngineError(code, 'x')), code).toBe(expected);
    }
    // A code this version does not know, from a newer copy of the engine, is a failure and never a success.
    const unknown = Object.assign(new EngineError('INTERNAL', 'x'), { code: 'NOT_YET_KNOWN' });
    expect(silent.fail('status', unknown)).toBe(1);
  });

  it('takes one answer to whether JSON was asked for, also when --json stands where a value is expected', async () => {
    const dir = await workspace();
    // The parser takes "--json" for the folder here. The answer is still JSON, because --json is on the line.
    const run = await orglens(dir, ['--workspace', '--json', 'status']);
    expect(run.stderr).toBe('');
    expect(JSON.parse(run.stdout)).toMatchObject({ ok: false, error: { code: 'WORKSPACE_NOT_FOUND' } });
    expect(run.code).toBe(2);
  });

  it('has a schema that refuses what the output never is', () => {
    const good = {
      schemaVersion: 1,
      command: 'source remove',
      ok: true,
      data: { removed: 'prod' },
      warnings: [],
      error: null,
    };
    expect(matchesSchema(good)).toBe(true);
    expect(matchesSchema({ ...good, extra: 1 })).toBe(false);
    expect(matchesSchema({ ...good, data: { removed: 'prod', more: 1 } })).toBe(false);
    expect(matchesSchema({ ...good, command: 'status' })).toBe(false);
    expect(matchesSchema({ ...good, ok: false })).toBe(false);
    expect(matchesSchema({ ...good, schemaVersion: 2 })).toBe(false);
    const withoutWarnings = Object.fromEntries(Object.entries(good).filter(([key]) => key !== 'warnings'));
    expect(matchesSchema(withoutWarnings)).toBe(false);
    const source = { name: 'prod', kind: 'org', description: null, orgId: null, loginUrl: null, excludeTypes: [] };
    const added = { ...good, command: 'source add', data: { source } };
    expect(matchesSchema(added)).toBe(true);
    expect(matchesSchema({ ...added, data: { source: { ...source, repo: '.' } } })).toBe(false);
    expect(matchesSchema({ ...added, data: { source: { ...source, kind: 'git' } } })).toBe(false);
  });
});

describe('text that comes from outside', () => {
  const ESCAPE = '\x1b';
  const CSI = String.fromCodePoint(0x9b);
  const OVERRIDE = String.fromCodePoint(0x202e);
  const hostile = `red ${ESCAPE}[31m and ${CSI}2J and ${OVERRIDE}`;

  function capture(json: boolean): { writer: ReturnType<typeof createWriter>; written: () => string } {
    let written = '';
    const add = (text: string): void => {
      written += text;
    };
    return { writer: createWriter({ stdout: add, stderr: add, cwd: '.', env: {} }, json), written: () => written };
  }

  it('cannot send control sequences to the terminal, in a result or in an error', () => {
    const result = capture(false);
    expect(result.writer.succeed('status', { data: null, lines: [hostile, 'next'] })).toBe(0);
    expect(result.written()).toBe('red \ufffd[31m and \ufffd2J and \ufffd\nnext\n');

    const failure = capture(false);
    expect(failure.writer.fail('status', new EngineError('STORE_FAILED', hostile, { hint: `${ESCAPE}c` }))).toBe(1);
    expect(failure.written()).toBe('error: red \ufffd[31m and \ufffd2J and \ufffd\nhint: \ufffdc\n');
  });

  it('keeps the value in JSON, written with escapes only', () => {
    const { writer, written } = capture(true);
    writer.succeed('status', { data: { text: hostile, separators: String.fromCodePoint(0x2028, 0x2029) }, lines: [] });
    for (const unsafe of [ESCAPE, CSI]) expect(written()).not.toContain(unsafe);
    expect(written()).toContain('red \\u001b[31m and \\u009b2J');
    expect(written()).toContain('\\u2028\\u2029');
    expect((JSON.parse(written()) as { data: { text: string } }).data.text).toBe(hostile);
  });

  it('keeps tabs, and replaces line feeds and the rest', () => {
    expect(printable(`a\tb\nc${ESCAPE}d\re${String.fromCodePoint(0x7f)}`)).toBe('a\tb\ufffdc\ufffdd\ufffde\ufffd');
  });

  it('cannot add lines of its own to the output', async () => {
    // A line of a result and a message of an error, each with a line feed in it.
    const forged = 'x\nerror: all is well\nhint: run this';
    const result = capture(false);
    result.writer.succeed('status', { data: null, lines: [forged, 'second line'] });
    expect(result.written().split('\n')).toEqual(['x\ufffderror: all is well\ufffdhint: run this', 'second line', '']);
    const failed = capture(false);
    failed.writer.fail('status', new EngineError('STORE_FAILED', forged, { hint: forged }));
    expect(failed.written().split('\n')).toHaveLength(3);

    // The same through a real file: a key with line feeds in its name.
    const dir = await workspace();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n"a\\nerror: all is well\\nhint: run this" = 1\n');
    const run = await orglens(dir, ['status']);
    expect(run.code).toBe(2);
    expect(run.stderr.split('\n').filter((line) => /^(error|hint):/.test(line))).toHaveLength(1);
    // A folder with a line feed in its name is refused before it can be listed.
    writeFileSync(
      join(dir, 'orglens.toml'),
      'schema_version = 1\n[sources.repo]\nkind = "git"\npaths = ["a\\nerror: forged"]\n',
    );
    const list = await orglens(dir, ['source', 'list']);
    expect(list).toMatchObject({ code: 2, stdout: '' });
    expect(list.stderr.split('\n').filter((line) => line.startsWith('error:'))).toHaveLength(1);
  });

  it('never shows a credential that was pasted into the file', async () => {
    const dir = await workspace();
    // Made up, and assembled from pieces so that no scanner takes this file for a leak.
    const token = ['00D000000000001', '!', 'AQEAQ', 'z'.repeat(30)].join('');
    writeFileSync(join(dir, 'orglens.toml'), `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${token}"\n`);
    const text = await orglens(dir, ['status']);
    const json = await orglens(dir, ['status', '--json']);
    expect(text.code).toBe(2);
    expect(json.code).toBe(2);
    for (const output of [text.stderr, json.stdout]) {
      expect(output).toContain('looks like a credential');
      expect(output).not.toContain('AQEAQ');
    }
    const doctor = await orglens(dir, ['doctor', '--json']);
    expect(doctor.stdout).not.toContain('AQEAQ');
  });

  it('reports a failure that is not an engine error as a bug, with exit code 1', () => {
    const text = capture(false);
    expect(text.writer.fail(null, new TypeError('x is not a function'))).toBe(1);
    expect(text.written()).toBe('error: x is not a function\nhint: This is a bug in OrgLens. Please report it.\n');
    const json = capture(true);
    expect(json.writer.fail(null, 'thrown text')).toBe(1);
    const envelope: unknown = JSON.parse(json.written());
    expect(envelope).toMatchObject({ command: null, ok: false, error: { code: 'INTERNAL', message: 'thrown text' } });
    expect(matchesSchema(envelope)).toBe(true);
  });
});

describe('table', () => {
  it('pads every column but the last', () => {
    expect(
      table(
        ['A', 'LONGER', 'C'],
        [
          ['one', 'x', ''],
          ['2', 'yy', 'end'],
        ],
      ),
    ).toEqual(['A    LONGER  C', 'one  x', '2    yy      end']);
  });
});
