/**
 * The step "refresh" of the live-org workflow (`live/refresh-org.ts`, work package 8 of Phase 4), against a mock org on
 * this machine that holds the fixture project. A deploy of the five changed files makes the mock hold the project with
 * them, and the deploy back the project as it is.
 */
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CoverageReport } from '../src/api/snapshot.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import { CHANGES } from './live/measure-dates.ts';
import { publicLog, type PublicLog } from './live/public-log.ts';
import { heldAgainstWhole, refreshOrg } from './live/refresh-org.ts';

const FIXTURE = join(FIXTURES_DIR, 'billing-sfdx', 'force-app');
const ORG_ID = '00Dxx0000000001EAA';
const USERNAME = 'ci.user@orglens-test.example';
const CLIENT_ID = '3MVG9clientidofthetestorg';
/** The date the org lists a changed component with: later than any date the mock gives otherwise. */
const LATER = '2026-03-01T10:00:00.000Z';

const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const dirs = tempDirs();
let mock: MockOrg;
/** The org as the repository holds the project, and with the five changed. */
let asIs: MockMetadata;
let changed: MockMetadata;

/** The mock org of the fixture project with the five changed files, whose dates move but those `stay` names. */
async function changedOrg(stay: readonly string[] = []): Promise<MockMetadata> {
  const copy = join(dirs.next(), 'force-app');
  cpSync(FIXTURE, copy, { recursive: true });
  for (const one of CHANGES) {
    const file = join(copy, 'main/default', one.path);
    writeFileSync(file, one.change(readFileSync(file, 'utf8')));
  }
  const org = await metadataFromSource(copy);
  org.pollsBeforeDone = 0;
  for (const one of CHANGES) {
    const id = `${one.type}:${one.fullName}`;
    if (!stay.includes(id)) org.modifiedAt.set(id, LATER);
  }
  return org;
}

/** A deploy to the org as it is makes it hold the five changed, and the deploy back the project as it is. */
function deploysSwap(): void {
  asIs.onDeploy = () => {
    mock.metadata = changed;
  };
  changed.onDeploy = () => {
    mock.metadata = asIs;
  };
}

beforeAll(async () => {
  mock = await startMockOrg({ orgId: ORG_ID });
});
afterAll(async () => {
  await mock.close();
});
beforeEach(async () => {
  asIs = await metadataFromSource(FIXTURE);
  asIs.pollsBeforeDone = 0;
  mock.metadata = asIs;
  mock.key = { username: USERNAME, clientId: CLIENT_ID, publicKey: pair.publicKey };
});
afterEach(() => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.key = null;
  dirs.cleanUp();
});

const environment = (): Record<string, string | undefined> => ({
  ...process.env,
  ORGLENS_JWT_TEST_ORG_LOGIN_URL: mock.url,
  ORGLENS_JWT_TEST_ORG_USERNAME: USERNAME,
  ORGLENS_JWT_TEST_ORG_CLIENT_ID: CLIENT_ID,
  ORGLENS_JWT_TEST_ORG_KEY: pair.privateKey,
});

const collected = (): { log: PublicLog; text: () => string } => {
  const log = publicLog(() => undefined);
  return { log, text: () => log.lines.join('\n') };
};

/** The lines without the times. */
const shown = (text: string): string[] =>
  text
    .replace(/after \d+\.\d s/g, 'after N s')
    .replace(/took \d+\.\d s, the whole snapshot \d+\.\d s/, 'took N s, the whole snapshot N s')
    .replace(/in \d+\.\d s/g, 'in N s')
    .replace(/after \d+ seconds/g, 'after N seconds')
    .split('\n');

/** The deploys the mock org was sent, each as whether it held the changed class. */
const deploys = (...orgs: MockMetadata[]): boolean[] =>
  orgs
    .flatMap((org) => org.deploys)
    .map((sent) => sent.texts.get('classes/InvoiceService.cls')?.includes('// Changed by the step') === true);

describe('refreshing a snapshot of the test org after five components changed', { timeout: 120_000 }, () => {
  it('takes a snapshot, sends the five changed, refreshes it, takes a whole one, sends the five back and compares', async () => {
    changed = await changedOrg();
    deploysSwap();
    const { log, text } = collected();
    const tmp = dirs.next();
    await refreshOrg(log, { env: environment(), tmp, pollMs: 5 });
    expect(log.failed).toBe(false);
    // The workspace with the files of the org is gone.
    expect(readdirSync(tmp)).toEqual([]);
    // The five changed, then the five as the repository holds them, and the org holds the project as it is again.
    expect(deploys(asIs, changed)).toEqual([true, false]);
    expect(mock.metadata).toBe(asIs);

    const lines = shown(text());
    expect(lines.slice(0, 7)).toEqual([
      'A refresh of a snapshot of the test org after five components of the fixture project changed (decision records 0106 and 0133)',
      '- ApexClass InvoiceService (classes/InvoiceService.cls): a comment line is added at its end.',
      '- CustomField Invoice__c.Amount__c (objects/Invoice__c/fields/Amount__c.field-meta.xml): its label is changed.',
      '- CustomField Account.Credit_Limit__c (objects/Account/fields/Credit_Limit__c.field-meta.xml): its label is changed.',
      '- ValidationRule Invoice__c.Paid_Requires_Paid_Date (objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml): its error message is changed.',
      '- LightningComponentBundle invoiceBadge (lwc/invoiceBadge/invoiceBadge.js): a comment line is added at its end.',
      'The first snapshot, snapshot #1, is complete after N s. The org lists 166 components. They were retrieved in 1 chunk.',
    ]);
    expect(lines).toContain(
      'The refresh, snapshot #2, is complete after N s. The org lists 166 components. It refreshes snapshot #1: 30 of them were taken over, the others retrieved in 1 chunk.',
    );
    expect(lines).toContain(
      'The whole snapshot, snapshot #3, is complete after N s. The org lists 166 components. They were retrieved in 1 chunk.',
    );
    const at = lines.indexOf('');
    expect(lines.slice(at)).toEqual([
      '',
      'The refresh took over 30 components (ApexClass 29, LightningComponentBundle 1). It took N s, the whole snapshot N s.',
      '- ApexClass InvoiceService: retrieved; its file differs from the first snapshot, and is the same as the whole snapshot.',
      '- CustomField Invoice__c.Amount__c: retrieved; its file differs from the first snapshot, and is the same as the whole snapshot.',
      '- CustomField Account.Credit_Limit__c: retrieved; its file differs from the first snapshot, and is the same as the whole snapshot.',
      '- ValidationRule Invoice__c.Paid_Requires_Paid_Date: retrieved; its file differs from the first snapshot, and is the same as the whole snapshot.',
      '- LightningComponentBundle invoiceBadge: retrieved; its file differs from the first snapshot, and is the same as the whole snapshot.',
      '',
      expect.stringMatching(
        /^Files: the refresh holds \d+, the whole snapshot \d+\. 0 paths differ in content or is held by one of them only: 0 of components the refresh took over, 0 of components both retrieved\.$/,
      ) as string,
      'Coverage: each type is listed, retrieved and analysed as in the whole snapshot.',
      'Status: the refresh is complete, the whole snapshot complete.',
      expect.stringMatching(
        /^Analysis: of the refresh \d+ components and \d+ references, of the whole snapshot \d+ components and \d+ references\.$/,
      ) as string,
      'Comparison: the engine finds no component that differs between the refresh and the whole snapshot.',
      'The refresh holds what the whole snapshot holds (pass mark 4 of Phase 4).',
    ]);
    for (const secret of [mock.url, '127.0.0.1', USERNAME, CLIENT_ID, ORG_ID]) expect(text()).not.toContain(secret);
  });

  it('fails where the refresh took over a class whose date did not move, and still sends the five back', async () => {
    changed = await changedOrg(['ApexClass:InvoiceService']);
    deploysSwap();
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    const lines = shown(text());
    expect(lines).toContain(
      '- ApexClass InvoiceService: taken over; its file is the same as the first snapshot, and differs from the whole snapshot.',
    );
    expect(lines).toContain(
      'Comparison: the engine finds 1 component that differ between the refresh and the whole snapshot: 1 the refresh took over, 0 both retrieved.',
    );
    expect(lines.slice(-2)).toEqual(
      [
        'The refresh does not hold the change of ApexClass InvoiceService as the whole snapshot does. The lines above say what it holds.',
        'The refresh does not hold what the whole snapshot holds (pass mark 4 of Phase 4): files of components the refresh took over: classes/InvoiceService.cls; components the refresh took over: ApexClass InvoiceService.',
      ].map((line) => `::error::${line}`),
    );
  });

  it('sends the five back after a deploy that was refused, and takes no snapshot after it', async () => {
    changed = await changedOrg();
    deploysSwap();
    asIs.deployProblems.push({
      type: 'ApexClass',
      fullName: 'InvoiceService',
      fileName: 'classes/InvoiceService.cls',
      problem: 'Invalid type: Nothing',
    });
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    // Both deploys were sent to the org as it is: the first was refused, so the org did not change.
    expect(asIs.deploys).toHaveLength(2);
    expect(text()).not.toContain('The refresh, snapshot');
    expect(text()).toContain(
      'The deploy of the five changed files was refused as a whole, so the test org holds the five as the repository does.',
    );
  });

  it('sends nothing once the time for it has passed, and does not take the whole snapshot late', async () => {
    changed = await changedOrg();
    deploysSwap();
    const late = collected();
    await refreshOrg(late.log, { env: environment(), pollMs: 5, sendUntilMs: 0 });
    expect(late.log.failed).toBe(true);
    expect(asIs.deploys).toHaveLength(0);
    expect(late.text()).toContain('Nothing was sent: 0 minutes have passed since the start of the step');

    const noWhole = collected();
    await refreshOrg(noWhole.log, { env: environment(), pollMs: 5, wholeUntilMs: 0 });
    expect(noWhole.log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    expect(noWhole.text()).toContain(
      'The whole snapshot was not taken: 0 minutes have passed since the start of the step',
    );
    expect(noWhole.text()).not.toContain('The whole snapshot, snapshot');
  });
});

describe('the refresh held against the whole snapshot', () => {
  const report = (status: string, types: [string, number][]): CoverageReport =>
    ({
      snapshot: { status },
      types: types.map(([type, listed]) => ({
        type,
        listed,
        retrieved: listed,
        analysed: listed,
        listing: 'ok',
        note: null,
        packaged: 0,
      })),
      analysis: { components: 10, references: 20 },
    }) as unknown as CoverageReport;
  const held = (files: [string, string][], takenOver: string[], takenOverPaths: string[]) => ({
    files: new Map(files),
    takenOver: new Set(takenOver),
    takenOverPaths: new Set(takenOverPaths),
  });
  const fixture = new Set(['ApexClass:InvoiceService', 'Profile:Billing_Clerk']);

  it('names what differs of the fixture project, counts the rest by type, and tells the refresh from the org', () => {
    const log = publicLog(() => undefined);
    const { lines, faults, others } = heldAgainstWhole(
      log,
      {
        report: report('partial', [
          ['ApexClass', 3],
          ['Profile', 2],
        ]),
        held: held(
          [
            ['classes/InvoiceService.cls', 'a'],
            ['classes/Other.cls', 'b'],
            ['profiles/Billing_Clerk.profile-meta.xml', 'c'],
            ['profiles/Secret.profile-meta.xml', 'd'],
          ],
          ['ApexClass:InvoiceService', 'ApexClass:Other'],
          ['classes/InvoiceService.cls', 'classes/Other.cls'],
        ),
      },
      {
        report: report('partial', [
          ['ApexClass', 3],
          ['Profile', 3],
        ]),
        held: held(
          [
            ['classes/InvoiceService.cls', 'A'],
            ['classes/Other.cls', 'b'],
            ['profiles/Billing_Clerk.profile-meta.xml', 'C'],
            ['profiles/Secret.profile-meta.xml', 'D'],
          ],
          [],
          [],
        ),
      },
      [
        { type: 'ApexClass', fullName: 'InvoiceService', change: 'changed' },
        { type: 'Profile', fullName: 'Billing_Clerk', change: 'changed' },
        { type: 'Profile', fullName: 'Secret', change: 'changed' },
      ],
      fixture,
    );
    expect(lines).toEqual([
      'Files: the refresh holds 4, the whole snapshot 4. 3 paths differ in content or is held by one of them only: 1 of components the refresh took over, 2 of components both retrieved.',
      'Coverage: 1 type differs from the whole snapshot: Profile.',
      'Status: the refresh is partial, the whole snapshot partial.',
      'Analysis: of the refresh 10 components and 20 references, of the whole snapshot 10 components and 20 references.',
      'Comparison: the engine finds 3 components that differ between the refresh and the whole snapshot: 1 the refresh took over, 2 both retrieved.',
    ]);
    expect(faults).toEqual([
      'files of components the refresh took over: classes/InvoiceService.cls',
      'components the refresh took over: ApexClass InvoiceService',
    ]);
    // A component outside the fixture project is counted by its type and not named.
    expect(others).toEqual([
      'files of components both retrieved: profiles/Billing_Clerk.profile-meta.xml, 1 path outside the fixture project',
      'the coverage of Profile',
      'components both retrieved: Profile Billing_Clerk, outside the fixture project Profile 1',
    ]);
    expect([...lines, ...faults, ...others].join('\n')).not.toContain('Secret');
  });
});
