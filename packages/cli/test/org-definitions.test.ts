/**
 * What the commands say of a repository that looks up missing definitions in its org (`org_definitions`, decision record
 * 0253): the report of a snapshot, every answer and the comparison name the snapshot of the org, in the text and in the
 * JSON.
 *
 * What an analysis makes of the definitions is tested in the engine. The org is a mock on this machine.
 */
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type * as Engine from '@sf-orglens/engine';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { commitAll, runGit } from './helpers/git.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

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
afterEach(dirs.cleanUp);

const meta = (type: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">${body}</${type}>\n`;
const CLASS = 'project/force-app/main/default/classes/Rig.cls';
const FIELD = 'CustomField:Kedge__c.Depth__c';
/** The line of a report or an answer that names the snapshot of the org. */
const lookedUpIn = (snapshot: number): RegExp =>
  new RegExp(
    `\\nWhat the files of the repository do not define was looked up in snapshot #${String(snapshot)} of "prod", taken \\d{4}-[^ ]+Z\\.\\n`,
    'u',
  );
const from = (snapshot: number): object => ({
  source: 'prod',
  snapshot,
  finishedAt: expect.stringMatching(/Z$/) as string,
});

/** A workspace whose repository holds one class, which reads a field through a lookup that only the org defines. */
function repoWorkspace(): string {
  const dir = dirs.next();
  const files: Record<string, string> = {
    'project/sfdx-project.json': JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }] }),
    [CLASS]: 'public class Rig { public static Object depth(Halyard__c h) { return h.Below__r.Depth__c; } }\n',
    [`${CLASS}-meta.xml`]: meta('ApexClass', '<apiVersion>66.0</apiVersion><status>Active</status>'),
    'orglens.toml': `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${mock.orgId}"\n[sources.repo]\nkind = "git"\nrepo = "project"\ntracks = "prod"\norg_definitions = true\n`,
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

/** Takes a snapshot of the org, whose lookup field `Below__c` leads to `Kedge__c`. */
async function snapshotOfOrg(dir: string): Promise<void> {
  const field = (name: string, body: string): string =>
    `<fields><fullName>${name}</fullName><label>${name}</label>${body}</fields>`;
  mock.classes = { Greeter: 'public class Greeter {}\n' };
  mock.dependencies = [];
  mock.objects = ['Account', 'Halyard__c', 'Kedge__c'];
  mock.extraFiles = {
    'objects/Halyard__c.object': meta(
      'CustomObject',
      `<label>Halyard</label>${field('Below__c', '<type>Lookup</type><referenceTo>Kedge__c</referenceTo>')}`,
    ),
    'objects/Kedge__c.object': meta(
      'CustomObject',
      `<label>Kedge</label>${field('Depth__c', '<type>Checkbox</type>')}`,
    ),
  };
  const taken = await orglens(dir, ['snapshot', 'prod'], {
    ORGLENS_JWT_PROD_LOGIN_URL: mock.url,
    ORGLENS_JWT_PROD_USERNAME: 'ci@example.com',
    ORGLENS_JWT_PROD_CLIENT_ID: 'client-id',
    ORGLENS_JWT_PROD_KEY: pair.privateKey,
  });
  expect(taken.code).toBe(0);
  expect(taken.stdout).not.toContain('What the files of the repository do not define');
}

describe('a repository with org_definitions', () => {
  it('is listed as one, and a report says where the org has no snapshot', async () => {
    const dir = repoWorkspace();
    const listed = await orglens(dir, ['source', 'list']);
    expect(listed.stdout).toMatch(/^repo +git +.*tracks prod and uses its definitions$/mu);
    expect((await orglensJson(dir, ['source', 'list'])).data).toMatchObject({
      sources: [{ name: 'prod' }, { name: 'repo', tracks: 'prod', orgDefinitions: true }],
    });

    const taken = await orglens(dir, ['snapshot', 'repo']);
    expect(taken).toMatchObject({ code: 0, stderr: '' });
    const note =
      'org_definitions of the source is true, and there was no snapshot of "prod" to take definitions from. The repository was analysed from its own files alone. Take a snapshot of "prod" if there is none yet, and then analyse the repository again.';
    expect(taken.stdout).toContain(`\n${note}\n`);
    expect((await orglensJson(dir, ['coverage', 'repo'])).data).toMatchObject({
      analysis: { definitionsFrom: null },
      issues: expect.arrayContaining([
        expect.objectContaining({
          severity: 'info',
          code: 'ORG_DEFINITIONS_NOT_FOUND',
          message: note,
          stage: 'analysis',
          component: null,
          details: { source: 'prod' },
        }),
      ]) as unknown[],
    });
    // Nothing says where the lookup leads.
    expect(await orglens(dir, ['impact', FIELD, '--source', 'repo'])).toMatchObject({
      code: 2,
      stderr: expect.stringContaining('knows no component') as string,
    });
  });

  it('names the snapshot of the org in its report and in every answer', async () => {
    const dir = repoWorkspace();
    await snapshotOfOrg(dir);
    for (const args of [
      ['snapshot', 'repo'],
      ['analyse', 'repo'],
      ['coverage', 'repo'],
    ]) {
      const shown = await orglens(dir, args);
      expect(shown).toMatchObject({ code: 0, stderr: '' });
      expect(shown.stdout).toMatch(lookedUpIn(1));
      expect((await orglensJson(dir, args)).data).toMatchObject({ analysis: { definitionsFrom: from(1) } });
    }

    const impact = await orglens(dir, ['impact', FIELD, '--source', 'repo']);
    expect(impact).toMatchObject({ code: 0, stderr: '' });
    expect(impact.stdout).toMatch(lookedUpIn(1));
    expect(impact.stdout).toMatch(/^1 +ApexClass:rig#method:depth\(halyard__c\) +confirmed +reads /mu);
    expect((await orglensJson(dir, ['impact', FIELD, '--source', 'repo'])).data).toMatchObject({
      snapshot: { source: 'repo', definitionsFrom: from(1) },
    });
    const access = await orglens(dir, ['access', 'ApexClass:Rig', '--source', 'repo']);
    expect(access.stdout).toMatch(lookedUpIn(1));
    for (const args of [
      ['access', 'ApexClass:Rig'],
      ['show', 'ApexClass:Rig'],
      ['list', 'ApexClass'],
    ]) {
      expect((await orglensJson(dir, [...args, '--source', 'repo'])).data).toMatchObject({
        snapshot: { source: 'repo', definitionsFrom: from(1) },
      });
    }
    // The org beside it takes definitions from nowhere.
    expect((await orglensJson(dir, ['list', 'ApexClass', '--source', 'prod'])).data).toMatchObject({
      snapshot: { definitionsFrom: null },
    });
  });

  it('is compared by its files alone where two of its analyses used other definitions, and the text says so', async () => {
    const dir = repoWorkspace();
    const [project, empty] = [join(dir, 'project'), dirs.next()];
    const base = commitAll(project, empty);
    expect((await orglens(dir, ['snapshot', 'repo'])).code).toBe(0);
    await snapshotOfOrg(dir);
    writeFileSync(
      join(dir, CLASS),
      readFileSync(join(dir, CLASS), 'utf8').replace(' }\n', ' static void more() {} }\n'),
    );
    runGit(project, empty, 'commit', '--quiet', '--all', '-m', 'Another');
    const head = runGit(project, empty, 'rev-parse', 'HEAD');
    expect((await orglens(dir, ['snapshot', 'repo'])).code).toBe(0);

    const other = await orglens(dir, ['compare', 'repo@1', 'repo@3']);
    expect(other).toMatchObject({ code: 0, stderr: '' });
    expect(other.stdout).toContain(
      '\nOnly the files are compared: snapshot #1 of "repo" with no definitions of an org and snapshot #3 of "repo" with the definitions of snapshot #2 of "prod" were analysed, so the analyses can differ where the files do not. To analyse both with the same definitions, run orglens analyse repo --snapshot 1 and orglens analyse repo --snapshot 3.\n',
    );
    expect(other.stdout).not.toContain('What the files');
    expect((await orglensJson(dir, ['compare', 'repo@1', 'repo@3'])).data).toMatchObject({
      analysis: 'otherOrgDefinitions',
      first: { definitionsFrom: null },
      second: { definitionsFrom: from(2) },
    });

    // As the line says, an analysis of the first again gives both the same ones, and one line names them for both.
    expect((await orglens(dir, ['analyse', 'repo', '--snapshot', '1'])).code).toBe(0);
    const same = await orglens(dir, ['compare', 'repo@1', 'repo@3']);
    expect(same.stdout.match(/What the files of/gu)).toHaveLength(1);
    expect(same.stdout).toMatch(lookedUpIn(2));
    expect((await orglensJson(dir, ['compare', 'repo@1', 'repo@3'])).data).toMatchObject({ analysis: 'compared' });
    // Held against the org itself, the line is about the repository alone.
    expect((await orglens(dir, ['compare', 'repo'])).stdout).toMatch(
      /\nWhat the files of snapshot #3 of "repo" do not define was looked up in snapshot #2 of "prod", taken /u,
    );

    const args = ['impact', '--source', 'repo', '--base', base, '--head', head];
    const changes = await orglens(dir, args);
    expect(changes.stdout).toMatch(lookedUpIn(2));
    const data = (await orglensJson(dir, args)).data as Engine.ChangesReport;
    expect([data.base.definitionsFrom, data.head.definitionsFrom]).toEqual([from(2), from(2)]);
    expect(data.definitionsNotFound).toBeNull();
    // The Markdown, which a workflow posts, says the same.
    await orglens(dir, [...args, '--markdown', 'answer.md']);
    expect(readFileSync(join(dir, 'answer.md'), 'utf8')).toMatch(lookedUpIn(2));
  });

  it('says in the answer about two commits, also in the Markdown, where the org has no snapshot', async () => {
    const dir = repoWorkspace();
    const base = commitAll(join(dir, 'project'), dirs.next());
    const args = ['impact', '--source', 'repo', '--base', base, '--head', base];
    const line =
      '\norg_definitions of the source is true, and there was no snapshot of "prod" to take definitions from. Both commits were analysed from their own files alone.\n';
    const shown = await orglens(dir, [...args, '--markdown', 'answer.md']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout).toContain(line);
    expect(readFileSync(join(dir, 'answer.md'), 'utf8')).toContain(line);
    expect((await orglensJson(dir, args)).data).toMatchObject({
      definitionsNotFound: 'prod',
      head: { definitionsFrom: null },
    });
  });
});
