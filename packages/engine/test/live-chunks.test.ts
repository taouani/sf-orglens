/**
 * The step "chunks" of the live-org workflow (`live/chunks-org.ts`, decision records 0154 and 0161), against a mock org
 * on this machine that holds the fixture project and the translations of one language, which it hands out with the
 * entries of the tabs its retrieve asks for, as run 45 of "Live org" showed a retrieve to do. A snapshot retrieves the
 * translations again with every tab, so its chunks change nothing of them.
 */
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComparisonReport } from '../src/api/compare.ts';
import type { ComponentKey } from '../src/core/keys.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import { chunksAgainst, chunksOrg, type Compared } from './live/chunks-org.ts';
import { publicLog } from './live/public-log.ts';

const FIXTURE = join(FIXTURES_DIR, 'billing-sfdx', 'force-app');
const ORG_ID = '00Dxx0000000001EAA';
const USERNAME = 'ci.user@orglens-test.example';
const CLIENT_ID = '3MVG9clientidofthetestorg';
const META = 'xmlns="http://soap.sforce.com/2006/04/metadata"';

const translations = (tabs: readonly string[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<Translations ${META}>\n${tabs.map((tab) => `    <customTabs>\n        <label>Factures</label>\n        <name>${tab}</name>\n    </customTabs>\n`).join('')}</Translations>\n`;

const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const dirs = tempDirs();
let mock: MockOrg;
let org: MockMetadata;

beforeAll(async () => {
  mock = await startMockOrg({ orgId: ORG_ID });
});
afterAll(async () => {
  await mock.close();
});
beforeEach(async () => {
  const copy = join(dirs.next(), 'force-app');
  cpSync(FIXTURE, copy, { recursive: true });
  mkdirSync(join(copy, 'main/default/translations'), { recursive: true });
  writeFileSync(join(copy, 'main/default/translations/fr.translation-meta.xml'), translations(['Invoice__c']));
  org = await metadataFromSource(copy);
  org.pollsBeforeDone = 0;
  // The translations hold an entry for each tab the retrieve asks for, and none for another.
  org.handOutIn = (member, members) =>
    member.type === 'Translations'
      ? {
          path: `translations/${member.fullName}.translation`,
          text: translations(members.filter((one) => one.type === 'CustomTab').map((one) => one.fullName)),
        }
      : undefined;
  mock.metadata = org;
  mock.key = { username: USERNAME, clientId: CLIENT_ID, publicKey: pair.publicKey };
});
afterEach(() => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.key = null;
  mock.intercept = null;
  dirs.cleanUp();
});

const environment = (): Record<string, string | undefined> => ({
  ...process.env,
  ORGLENS_JWT_TEST_ORG_LOGIN_URL: mock.url,
  ORGLENS_JWT_TEST_ORG_USERNAME: USERNAME,
  ORGLENS_JWT_TEST_ORG_CLIENT_ID: CLIENT_ID,
  ORGLENS_JWT_TEST_ORG_KEY: pair.privateKey,
});

/** The lines without the times. */
const shown = (lines: readonly string[]): string[] => lines.map((line) => line.replace(/after \d+\.\d s/, 'after N s'));

describe('measuring what the chunks of a snapshot change in the test org', { timeout: 120_000 }, () => {
  it('takes three whole snapshots, the second with small chunks, and finds no translation that differs for them', async () => {
    const log = publicLog(() => undefined);
    const tmp = dirs.next();
    const { abandoned } = await chunksOrg(log, { env: environment(), tmp, smallWeight: 20 });
    expect(abandoned).toEqual([]);
    expect(log.failed ? log.lines : []).toEqual([]);
    const lines = shown(log.lines);
    expect(lines[0]).toBe(
      'What the chunks of a snapshot change in what the test org hands out (decision records 0154 and 0161): three whole snapshots, the second with smaller chunks.',
    );
    expect(lines[1]).toMatch(
      /^The first snapshot, snapshot #1, is complete after N s\. The org lists \d+ components, retrieved in 1 chunk of a weight of 3000 at most\.$/,
    );
    expect(lines[2]).toMatch(
      /^The second snapshot, snapshot #2, is complete after N s\. The org lists \d+ components, retrieved in \d+ chunks of a weight of 20 at most\.$/,
    );
    expect(lines[3]).toMatch(
      /^The third snapshot, snapshot #3, is complete after N s\. .* 1 chunk of a weight of 3000/,
    );
    // Each snapshot retrieves the translations again with every tab, so they hold an entry of each, whatever their
    // chunks were (decision record 0161).
    expect(lines.slice(4)).toEqual([
      '',
      'No component differs for the chunks alone: the second snapshot holds each component as the first or the third does.',
      'The comparison of the first and the second snapshot counts no translation that differs.',
      'The first and the third snapshot, whose chunks were planned alike, hold every component alike.',
    ]);
    // The folder of the snapshots is gone.
    expect(readdirSync(tmp)).toEqual([]);
    // The second snapshot asked for its components in more retrieves than the first and the third.
    expect(org.retrieves.length).toBeGreaterThan(3);
  });

  it('warns of a type that differs for the chunks alone and that the comparison does not count as a translation', async () => {
    org.handOutIn = (member, members) =>
      member.type === 'CustomTab'
        ? {
            path: `tabs/${member.fullName}.tab`,
            text: `<?xml version="1.0" encoding="UTF-8"?>\n<CustomTab ${META}>\n    <customObject>true</customObject>\n    <motif>Custom${String(members.length > 30 ? 1 : 2)}: Heart</motif>\n</CustomTab>\n`,
          }
        : undefined;
    const log = publicLog(() => undefined);
    await chunksOrg(log, { env: environment(), tmp: dirs.next(), smallWeight: 20 });
    expect(log.failed ? log.lines : []).toEqual([]);
    expect(log.lines.slice(5)).toEqual([
      '1 component differs for the chunks alone, 1 difference of its files in all: the second snapshot holds it otherwise than the first and the third, which hold it alike. By type: CustomTab 1.',
      'The comparison of the first and the second snapshot counts no translation that differs.',
      'The first and the third snapshot, whose chunks were planned alike, hold every component alike.',
      '::warning::Components of CustomTab differed for the chunks alone where the comparison does not count them as differences that may come from the chunks (RETRIEVE_DEPENDENT_TYPES and RETRIEVE_DEPENDENT_PARTS, decision records 0154 and 0161).',
    ]);
  });

  it('takes no snapshot once the time for it has passed, and fails', async () => {
    const log = publicLog(() => undefined);
    await chunksOrg(log, { env: environment(), tmp: dirs.next(), smallWeight: 20, startUntilMs: 0 });
    expect(log.failed).toBe(true);
    expect(log.lines.at(-1)).toContain('The first snapshot was not taken: 0 minutes have passed since the start');
    expect(org.retrieves).toEqual([]);
  });

  it('does not wait for a snapshot once the time for it has passed, and removes its folder when it ends', async () => {
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The org does not answer what became of a retrieve until the test says so.
    mock.intercept = async (request) => {
      if (request.body.includes('checkRetrieveStatus')) await released;
      return undefined;
    };
    const log = publicLog(() => undefined);
    const tmp = dirs.next();
    const { abandoned } = await chunksOrg(log, { env: environment(), tmp, waitUntilMs: 500 });
    expect(log.failed).toBe(true);
    expect(abandoned).toHaveLength(1);
    expect(log.lines.at(-1)).toBe('::error::The first snapshot did not end within 0 minutes of the start of the step.');
    // The folder stays while the snapshot goes on, and goes once it ended.
    expect(readdirSync(tmp)).toHaveLength(1);
    release();
    await Promise.all(abandoned);
    await vi.waitFor(() => {
      expect(readdirSync(tmp)).toEqual([]);
    });
  });

  it('reads nothing where the login fails', async () => {
    mock.key = null;
    const log = publicLog(() => undefined);
    await chunksOrg(log, { env: environment(), tmp: dirs.next() });
    expect(log.failed).toBe(true);
    expect(log.lines.join('\n')).toContain('Nothing was read, because the login to the test org failed');
    expect(org.retrieves).toEqual([]);
  });
});

describe('the step as a program', { timeout: 120_000 }, () => {
  /** Starts the tool from source, as the workflow does, without blocking this process, where the mock org answers. */
  const run = (
    env: Record<string, string | undefined>,
    ...args: string[]
  ): Promise<{ stdout: string; stderr: string; code: number | null }> =>
    new Promise((resolve) => {
      const script = fileURLToPath(new URL('./live/chunks-org.ts', import.meta.url));
      const child = spawn(process.execPath, ['--no-warnings', script, ...args], { env });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      child.on('close', (code) => {
        resolve({ stdout, stderr, code });
      });
    });

  it('measures from source, prints nothing but its own lines, and ends with 0', async () => {
    const home = dirs.next();
    const measured = await run({ ...environment(), HOME: home, USERPROFILE: home });
    expect(measured.stderr).toBe('');
    // The fixture project fits into one chunk of either weight, so nothing differs.
    expect(measured.stdout).toContain(
      'No component differs for the chunks alone: the second snapshot holds each component as the first or the third does.\n',
    );
    expect(measured.stdout).not.toContain(USERNAME);
    expect(measured.stdout).not.toContain(mock.url);
    expect(measured.code).toBe(0);
  });

  it('takes no argument', async () => {
    expect(await run(environment(), 'now')).toEqual({
      code: 1,
      stderr: '',
      stdout: '::error::The tool that measures the chunks of the test org takes no argument. Nothing was read.\n',
    });
    expect(org.retrieves).toEqual([]);
  });
});

describe('the three comparisons held against each other', () => {
  type Component = ComparisonReport['components'][number];
  const component = (type: string, fullName: string, change: Component['change'], differences = 1): Component =>
    ({
      key: `${type}:${fullName.toLowerCase()}`,
      type,
      fullName,
      change,
      files: [{ first: 'a', second: 'b', differences: Array.from({ length: differences }, () => ({})) }],
    }) as unknown as Component;
  const report = (components: Component[], more: Partial<Compared> = {}): Compared => ({
    components,
    notRead: [],
    retrieveDependent: [],
    ...more,
  });

  it('tells the chunks from the org, counts the differences and what one side holds alone, and names no component', () => {
    const log = publicLog(() => undefined);
    const { lines, unlisted } = chunksAgainst(log, {
      first: report(
        [
          component('Translations', 'fr', 'changed', 3),
          component('CustomObjectTranslation', 'Thing__c-fr', 'changed', 2),
          component('ProfilePasswordPolicy', 'Policy1', 'changed'),
          component('ApexClass', 'Lantern', 'changed'),
          component('CustomFieldTranslation', 'Thing__c-fr.Field__c', 'added'),
          component('CustomObjectTranslation', 'Thing__c-de', 'removed'),
        ],
        {
          retrieveDependent: [
            { type: 'CustomFieldTranslation', components: 1 },
            { type: 'CustomObjectTranslation', components: 1 },
            { type: 'Translations', components: 1 },
          ],
          notRead: [
            {
              key: 'ApexPage:taper' as ComponentKey,
              type: 'ApexPage',
              fullName: 'Taper',
              heldBy: 'first',
              reason: 'notRetrieved',
            },
            {
              key: 'Translations:de' as ComponentKey,
              type: 'Translations',
              fullName: 'de',
              heldBy: 'first',
              reason: 'notRetrieved',
            },
          ],
        },
      ),
      third: report(
        [
          component('Translations', 'fr', 'changed'),
          component('CustomObjectTranslation', 'Thing__c-fr', 'changed'),
          component('ProfilePasswordPolicy', 'Policy1', 'changed'),
          component('CustomFieldTranslation', 'Thing__c-fr.Field__c', 'added'),
          component('CustomObjectTranslation', 'Thing__c-de', 'removed'),
          component('Layout', 'Beacon', 'changed'),
        ],
        {
          notRead: [
            {
              key: 'Translations:de' as ComponentKey,
              type: 'Translations',
              fullName: 'de',
              heldBy: 'first',
              reason: 'notRetrieved',
            },
          ],
        },
      ),
      org: report([component('ApexClass', 'Lantern', 'changed'), component('ApexClass', 'Wick', 'same')]),
    });
    expect(lines).toEqual([
      '5 components differ for the chunks alone, 8 differences of their files in all: the second snapshot holds them otherwise than the first and the third, which hold them alike. By type: CustomFieldTranslation 1, CustomObjectTranslation 2, ProfilePasswordPolicy 1, Translations 1. Of them, 2 are held by one side only.',
      'The comparison of the first and the second snapshot counts translations that differ, which may differ for the chunks alone: CustomFieldTranslation 1, CustomObjectTranslation 1, Translations 1.',
      'The org handed out 1 component otherwise in the first and the third snapshot, whose chunks were planned alike, 1 difference of its files in all. By type: ApexClass 1.',
      '1 component differs between the second snapshot and only one of the other two, which hold it alike as far as the comparison tells and both read it.',
      '1 component is not compared for the chunks alone: the second snapshot lacks it, or alone holds it, where the first and the third agree, and the comparison sets it apart as not read. By type: Translations 1.',
      '1 component is not compared otherwise, held by one snapshot and not read by another. By type: ApexPage 1.',
    ]);
    // The translation of an object that comes or goes is not counted by the comparison, nor is the policy.
    expect(unlisted).toEqual(['CustomObjectTranslation', 'ProfilePasswordPolicy']);
    expect(lines.join('\n')).not.toMatch(/Thing__c|Policy1|Lantern|Taper|Beacon/);
  });

  it('names a translation that differs for the chunks alone where the comparison counts none (decision record 0161)', () => {
    // Both snapshots retrieved their translations again with what they translate, so the comparison counts none.
    const log = publicLog(() => undefined);
    const differing = report([component('Translations', 'fr', 'changed')]);
    const { lines, unlisted } = chunksAgainst(log, { first: differing, third: differing, org: report([]) });
    expect(lines.slice(0, 2)).toEqual([
      '1 component differs for the chunks alone, 1 difference of its files in all: the second snapshot holds it otherwise than the first and the third, which hold it alike. By type: Translations 1.',
      'The comparison of the first and the second snapshot counts no translation that differs.',
    ]);
    expect(unlisted).toEqual(['Translations']);
  });

  it('says that nothing differs where nothing does', () => {
    const log = publicLog(() => undefined);
    expect(chunksAgainst(log, { first: report([]), third: report([]), org: report([]) })).toEqual({
      lines: [
        'No component differs for the chunks alone: the second snapshot holds each component as the first or the third does.',
        'The comparison of the first and the second snapshot counts no translation that differs.',
        'The first and the third snapshot, whose chunks were planned alike, hold every component alike.',
      ],
      unlisted: [],
    });
  });
});
