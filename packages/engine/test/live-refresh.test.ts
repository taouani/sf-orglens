/**
 * The step "refresh" of the live-org workflow (`live/refresh-org.ts`, work package 8 of Phase 4), against a mock org on
 * this machine that holds the fixture project. A deploy of the changed files makes the mock hold the project with
 * them, and the deploy back the project as it is.
 */
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { workspacePaths } from '../src/api/layout.ts';
import { DATED_TYPES } from '../src/api/refresh.ts';
import type { CoverageReport } from '../src/api/snapshot.ts';
import { openStore } from '../src/store/open.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { fixtureDependencyRows } from './helpers/fixture-dependencies.ts';
import { dependencyRow, mockDependencies } from './helpers/mock-dependencies.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import { REFRESH_CHANGES as CHANGES } from './live/measure-dates.ts';
import { publicLog, type PublicLog } from './live/public-log.ts';
import {
  accessLine,
  crossChecksHeld,
  heldAgainstWhole,
  keptLine,
  partsOf,
  refreshOrg,
  type Compared,
  type Held,
  type HeldRow,
} from './live/refresh-org.ts';
import { fixtureComponents } from './live/test-org.ts';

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
/** The org as the repository holds the project, and with the components of the step "dates" changed. */
let asIs: MockMetadata;
let changed: MockMetadata;

/**
 * The mock org of the fixture project with the changed files, whose dates move but those `stay` names. With
 * `everyDate`, the date of every component of the types a refresh takes over moves.
 */
async function changedOrg(stay: readonly string[] = [], everyDate = false): Promise<MockMetadata> {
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
  if (everyDate) {
    for (const one of fixtureComponents()) {
      if (DATED_TYPES.includes(one.type)) org.modifiedAt.set(`${one.type}:${one.fullName}`, LATER);
    }
  }
  return org;
}

/** A problem the org finds in a deploy that holds the changed class, and in no other. */
const refusingTheChange = (sent: MockMetadata['deploys'][number]) =>
  sent.texts.get('classes/InvoiceService.cls')?.includes('// Changed by the step') === true
    ? [
        {
          type: 'ApexClass',
          fullName: 'InvoiceService',
          fileName: 'classes/InvoiceService.cls',
          problem: 'Invalid type: Nothing',
        },
      ]
    : [];

/** A deploy to the org as it is makes it hold the components changed, and the deploy back the project as it is. */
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
  // The Dependency API reports the rows of the project, whichever way the org holds it: no change moves an id.
  mock.dependencies = mockDependencies(fixtureDependencyRows(asIs));
  mock.key = { username: USERNAME, clientId: CLIENT_ID, publicKey: pair.publicKey };
});
afterEach(() => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.key = null;
  mock.intercept = null;
  mock.dependencies = null;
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
    .replace(/took \d+\.\d s, the (second )?whole snapshot \d+\.\d s/g, 'took N s, the $1whole snapshot N s')
    .replace(/\d+\.\d s against \d+\.\d s/g, 'N s against N s')
    .replace(/in \d+\.\d s/g, 'in N s')
    .replace(/after \d+ seconds/g, 'after N seconds')
    .replace(/\d+\.\d s to /g, 'N s to ')
    .split('\n');

/** The deploys the mock org was sent, each as whether it held the changed class. */
const deploys = (...orgs: MockMetadata[]): boolean[] =>
  orgs
    .flatMap((org) => org.deploys)
    .map((sent) => sent.texts.get('classes/InvoiceService.cls')?.includes('// Changed by the step') === true);

/** The line of the parts of the time of a snapshot of the mock org, without the times. */
const TIME =
  'Its time: N s to open the workspace and log in, N s to list the org, N s to plan the chunks, store the listing and take over files, N s to retrieve the chunks, N s to retrieve the access components, translations and settings of profiles again, N s to ask the Dependency API, N s to describe and list the objects and end the snapshot, N s to analyse and store.';
/**
 * The same of a refresh that took over the four types that give access and found no translation and no setting of a
 * profile (records 0177 and 0178).
 */
const TIME_LENT = TIME.replace(
  ' N s to retrieve the access components, translations and settings of profiles again,',
  '',
);
/** The line of the time of the second refresh against that of the second whole snapshot, faster or not. */
const SECOND_TIME =
  /^(::warning::)?The second refresh took (less|no less) time than the second whole snapshot: N s against N s\./;

describe('refreshing a snapshot of the test org after components changed', { timeout: 120_000 }, () => {
  it('takes a snapshot, sends the components changed, refreshes it, takes a whole one, refreshes that, sends them back and compares', async () => {
    changed = await changedOrg();
    deploysSwap();
    const { log, text } = collected();
    const tmp = dirs.next();
    await refreshOrg(log, { env: environment(), tmp, pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    // The workspace with the files of the org is gone.
    expect(readdirSync(tmp)).toEqual([]);
    // The components changed, then as the repository holds them, and the org holds the project as it is again.
    expect(deploys(asIs, changed)).toEqual([true, false]);
    expect(mock.metadata).toBe(asIs);
    // Both deploys hold the profile and no permission set, muting permission set or group (decision record 0176).
    for (const sent of [...asIs.deploys, ...changed.deploys]) {
      expect(sent.files).toContain('profiles/Billing_Clerk.profile');
      expect(sent.files.filter((file) => /^(muting)?permissionset(group)?s\//.test(file))).toEqual([]);
    }

    const lines = shown(text());
    expect(lines.slice(0, 3 + CHANGES.length)).toEqual([
      'A refresh of a snapshot of the test org after components of the fixture project changed (decision records 0106, 0133, 0174, 0176 and 0177)',
      '- ApexClass InvoiceService (classes/InvoiceService.cls): a comment line is added at its end.',
      '- CustomField Invoice__c.Amount__c (objects/Invoice__c/fields/Amount__c.field-meta.xml): its label is changed.',
      '- CustomField Account.Credit_Limit__c (objects/Account/fields/Credit_Limit__c.field-meta.xml): its label is changed.',
      '- ValidationRule Invoice__c.Paid_Requires_Paid_Date (objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml): its error message is changed.',
      '- LightningComponentBundle invoiceBadge (lwc/invoiceBadge/invoiceBadge.js): a comment line is added at its end.',
      // The others of the step "dates", whose test holds their lines.
      ...CHANGES.slice(5).map((one) => `- ${one.type} ${one.fullName} (${one.path}): ${one.what}.`),
      'The first snapshot, snapshot #1, is complete after N s. The org lists 192 components. They were retrieved in 1 chunk. The chunks were planned by the estimates of the types.',
      TIME,
    ]);
    // Each snapshot says what took its time. The second refresh did not retrieve the four types that give access.
    expect(lines.filter((line) => line.startsWith('Its time: '))).toEqual([TIME, TIME, TIME, TIME_LENT, TIME]);
    expect(lines).toContain(
      'The refresh, snapshot #2, is complete after N s. The org lists 192 components. It refreshes snapshot #1: 44 of them were taken over, the others retrieved in 1 chunk. The chunks were planned by the sizes of snapshot #1, which held 61 of the 61 components retrieved by name.',
    );
    expect(lines).toContain(
      'The whole snapshot, snapshot #3, is complete after N s. The org lists 192 components. They were retrieved in 1 chunk. The chunks were planned by the sizes of snapshot #2, which held 105 of the 105 components retrieved by name.',
    );
    // The second refresh, of the whole snapshot, takes over the four types that give access too (decision record 0177).
    expect(lines).toContain(
      'The second refresh, snapshot #4, is complete after N s. The org lists 192 components. It refreshes snapshot #3: 64 of them were taken over, the others retrieved in 1 chunk. The chunks were planned by the sizes of snapshot #3, which held 41 of the 41 components retrieved by name.',
    );
    expect(lines).toContain(
      'The second whole snapshot, snapshot #5, is complete after N s. The org lists 192 components. They were retrieved in 1 chunk. The chunks were planned by the sizes of snapshot #4, which held 105 of the 105 components retrieved by name.',
    );
    const at = lines.indexOf('');
    expect(lines.slice(at)).toEqual([
      '',
      'The refresh took over 44 components (ApexClass 35, ApexPage 1, ApexTrigger 2, AuraDefinitionBundle 1, EmailTemplate 1, LightningComponentBundle 1, ReportType 3). It took N s, the whole snapshot N s.',
      'The refresh retrieved the profiles, permission sets, permission set groups and muting permission sets again: the org lists Profile Billing_Clerk with another id or date of change.',
      // Each type of the rows it kept holds a changed component, whose rows it asked for (decision record 0179).
      expect.stringMatching(
        /^The refresh kept \d+ rows of the Dependency API of the snapshot it refreshes, of 41 components it took over \(ApexClass 35, ApexPage 1, ApexTrigger 2, AuraDefinitionBundle 1, EmailTemplate 1, LightningComponentBundle 1\), and held them against what the org gave\.$/,
      ) as string,
      '- ApexClass InvoiceService: retrieved; its file holds the change, and is the same as the whole snapshot.',
      '- CustomField Invoice__c.Amount__c: retrieved; its file holds the change, and is the same as the whole snapshot.',
      '- CustomField Account.Credit_Limit__c: retrieved; its file holds the change, and is the same as the whole snapshot.',
      '- ValidationRule Invoice__c.Paid_Requires_Paid_Date: retrieved; its file holds the change, and is the same as the whole snapshot.',
      '- LightningComponentBundle invoiceBadge: retrieved; its file holds the change, and is the same as the whole snapshot.',
      ...CHANGES.slice(5).map(
        (one) =>
          `- ${one.type} ${one.fullName}: retrieved; its file holds the change, and is the same as the whole snapshot.`,
      ),
      'Of the other 44 components of the fixture project of the types a refresh takes over, the refresh took over 44.',
      '',
      expect.stringMatching(
        /^Files: the refresh holds \d+, the whole snapshot \d+\. 0 paths differ in content or are held by one of them only: 0 of components the refresh took over, 0 that the first and the whole snapshot hold alike, 0 that the org handed out otherwise in the first and the whole snapshot\.$/,
      ) as string,
      'Coverage: each type is listed, retrieved and analysed as in the whole snapshot.',
      'Status: the refresh is complete, the whole snapshot complete.',
      expect.stringMatching(
        /^Analysis: of the refresh \d+ components and \d+ references, of the whole snapshot \d+ components and \d+ references\.$/,
      ) as string,
      expect.stringMatching(
        /^Comparison: the org changed \d+ components between the first and the whole snapshot: .*ApexClass InvoiceService.*\.$/,
      ) as string,
      'Comparison: the engine finds no component that differs between the refresh and the whole snapshot.',
      expect.stringMatching(
        /^Cross-check: the refresh is whole with (\d+) rows after \d+ requests, the whole snapshot whole with \1 rows after \d+ requests\.$/,
      ) as string,
      'Cross-check: 0 rows of the Dependency API are held by one of them only: 0 from components the org did not change, 0 from a component it changed between the first and the whole snapshot.',
      'Cross-check: the refresh misses 0 pairs, the whole snapshot 0; 0 pairs are missed by one of them only.',
      'The refresh holds what the whole snapshot holds (pass mark 4 of Phase 4).',
      '',
      'The second refresh took over 64 components (ApexClass 36, ApexComponent 1, ApexPage 2, ApexTrigger 3, AuraDefinitionBundle 2, CustomApplication 1, CustomPermission 1, EmailFolder 1, EmailTemplate 2, ExternalCredential 1, FlexiPage 1, LightningComponentBundle 2, MutingPermissionSet 1, NamedCredential 1, PermissionSet 2, PermissionSetGroup 1, Profile 1, QuickAction 1, ReportType 4). It took N s, the second whole snapshot N s.',
      'The second refresh took over the profiles, permission sets, permission set groups and muting permission sets, and did not retrieve them again.',
      // The types without a row are asked for with the rest, which a refresh asks for as a whole snapshot does.
      expect.stringMatching(
        /^The second refresh kept \d+ rows of the Dependency API of the snapshot it refreshes, of 50 components it took over \(ApexClass 36, ApexComponent 1, ApexPage 2, ApexTrigger 3, AuraDefinitionBundle 2, EmailTemplate 2, FlexiPage 1, LightningComponentBundle 2, QuickAction 1\), and held them against what the org gave\.$/,
      ) as string,
      'Of the 59 components of the fixture project of the types a refresh takes over, the second refresh took over 59.',
      '',
      expect.stringMatching(
        /^Files: the second refresh holds \d+, the second whole snapshot \d+\. 0 paths differ in content or are held by one of them only: 0 of components the second refresh took over, 0 that the first whole snapshot and the second whole snapshot hold alike, 0 that the org handed out otherwise in the first whole snapshot and the second whole snapshot\.$/,
      ) as string,
      'Coverage: each type is listed, retrieved and analysed as in the second whole snapshot.',
      'Status: the second refresh is complete, the second whole snapshot complete.',
      expect.stringMatching(
        /^Analysis: of the second refresh \d+ components and \d+ references, of the second whole snapshot \d+ components and \d+ references\.$/,
      ) as string,
      'Comparison: the org changed 0 components between the first whole snapshot and the second whole snapshot.',
      'Comparison: the engine finds no component that differs between the second refresh and the second whole snapshot.',
      expect.stringMatching(
        /^Cross-check: the second refresh is whole with (\d+) rows after \d+ requests, the second whole snapshot whole with \1 rows after \d+ requests\.$/,
      ) as string,
      'Cross-check: 0 rows of the Dependency API are held by one of them only: 0 from components the org did not change, 0 from a component it changed between the first whole snapshot and the second whole snapshot.',
      'Cross-check: the second refresh misses 0 pairs, the second whole snapshot 0; 0 pairs are missed by one of them only.',
      'The second refresh holds what the second whole snapshot holds (pass mark 6 of the gate).',
      expect.stringMatching(SECOND_TIME) as string,
    ]);
    // The second refresh asks for every type as the second whole snapshot does, and sends no more requests.
    const requests = lines
      .flatMap(
        (line) =>
          /^Cross-check: the second refresh .* after (\d+) requests, .* after (\d+) requests\.$/.exec(line) ?? [],
      )
      .slice(1)
      .map(Number);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toBeLessThanOrEqual(requests[1] ?? 0);
    for (const secret of [mock.url, '127.0.0.1', USERNAME, CLIENT_ID, ORG_ID]) expect(text()).not.toContain(secret);
  });

  it('fails where the refresh took over a class whose date did not move, and still sends the files back', async () => {
    changed = await changedOrg(['ApexClass:InvoiceService']);
    deploysSwap();
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    const lines = shown(text());
    expect(lines).toContain(
      '- ApexClass InvoiceService: taken over; its file does not hold the change, and differs from the whole snapshot.',
    );
    expect(lines).toContain(
      'Of the other 44 components of the fixture project of the types a refresh takes over, the refresh took over 44.',
    );
    expect(lines).toContain(
      'Comparison: the engine finds 1 component that differs between the refresh and the whole snapshot: 1 the refresh took over, 0 both retrieved that the org did not change, 0 both retrieved that the org changed.',
    );
    // The lines of the first refresh end before the empty line that starts those of the second.
    const second = lines.findIndex((line) => line.startsWith('The second refresh took over'));
    expect(lines.slice(second - 3, second - 1)).toEqual(
      [
        'The refresh does not hold the change of ApexClass InvoiceService as the whole snapshot does. The lines above say what it holds.',
        'The refresh does not hold what the whole snapshot holds (pass mark 4 of Phase 4): files of components the refresh took over: classes/InvoiceService.cls; components the refresh took over: ApexClass InvoiceService.',
      ].map((line) => `::error::${line}`),
    );
    // The second refresh holds what the second whole snapshot holds: the class did not change since the first whole one.
    expect(lines).toContain('The second refresh holds what the second whole snapshot holds (pass mark 6 of the gate).');
  });

  it('sends the files back after a deploy that was refused, and takes no snapshot after it', async () => {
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
      'The deploy of the changed files was refused as a whole, so the test org holds the files as the repository does.',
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

  it('sends the files back after the org refused the changed ones, and says that the org holds them as before', async () => {
    changed = await changedOrg();
    // The org refuses the changed files, and the files as the repository holds them leave it as it is.
    asIs.problemsOf = refusingTheChange;
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs)).toEqual([true, false]);
    expect(mock.metadata).toBe(asIs);
    expect(text()).not.toContain('The refresh, snapshot');
    expect(text()).not.toContain('Deploy the fixture project again');
  });

  it('says that the org may hold the changed files where the deploy back fails', async () => {
    changed = await changedOrg();
    deploysSwap();
    changed.problemsOf = () => [
      {
        type: 'ApexClass',
        fullName: 'InvoiceService',
        fileName: 'classes/InvoiceService.cls',
        problem: 'Invalid type: Nothing',
      },
    ];
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    expect(mock.metadata).toBe(changed);
    expect(shown(text())).toContain(
      'The test org may still hold the changed files. Deploy the fixture project again (the step "deploy").',
    );
  });

  it('sends the files back where the refresh fails, with the first login where a new one fails', async () => {
    changed = await changedOrg();
    asIs.onDeploy = () => {
      mock.metadata = changed;
      // No login works from now on: the refresh fails, and so does the login before the deploy back.
      mock.key = null;
    };
    changed.onDeploy = () => {
      mock.metadata = asIs;
    };
    const { log, text } = collected();
    const tmp = dirs.next();
    await refreshOrg(log, { env: environment(), tmp, pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    expect(mock.metadata).toBe(asIs);
    expect(readdirSync(tmp)).toEqual([]);
    expect(text()).toMatch(/^::error::The refresh did not end: [A-Z_]+/m);
    expect(text()).not.toContain('The whole snapshot, snapshot');
    expect(text()).toContain('The login again before the deploy back failed, so that deploy uses the first login.');
  });

  it('sends nothing where the org holds a change already, as after a run that stopped between its deploys', async () => {
    changed = await changedOrg();
    deploysSwap();
    mock.metadata = changed;
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(changed.deploys).toEqual([]);
    expect(shown(text()).slice(-2)).toEqual([
      `::error::The test org holds the change of ApexClass InvoiceService, CustomField Invoice__c.Amount__c, CustomField Account.Credit_Limit__c, ValidationRule Invoice__c.Paid_Requires_Paid_Date, LightningComponentBundle invoiceBadge, ${CHANGES.slice(
        5,
        -1,
      )
        .map((one) => `${one.type} ${one.fullName}`)
        .join(', ')} and Profile Billing_Clerk already: a run before this one stopped between its two deploys.`,
      'Nothing was sent. Deploy the fixture project again (the step "deploy").',
    ]);
  });

  it('fails where the refresh took nothing over', async () => {
    changed = await changedOrg([], true);
    deploysSwap();
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    const lines = shown(text());
    expect(lines).toContain(
      'Of the other 44 components of the fixture project of the types a refresh takes over, the refresh took over 0.',
    );
    expect(lines).toContain('::error::The refresh took nothing over, so the run does not show a refresh at work.');
    expect(lines).not.toContain('The refresh holds what the whole snapshot holds (pass mark 4 of Phase 4).');
  });

  it('warns where the org lists a component that did not change with another date, and still shows the pass mark', async () => {
    changed = await changedOrg();
    for (const id of ['ApexPage:InvoiceDetail', 'ApexClass:InvoiceArchive']) changed.modifiedAt.set(id, LATER);
    deploysSwap();
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed ? log.lines : []).toEqual([]);
    const lines = shown(text());
    expect(lines).toContain(
      'Of the other 44 components of the fixture project of the types a refresh takes over, the refresh took over 42.',
    );
    expect(lines).toContain(
      '::warning::The refresh retrieved 2 components of the fixture project that did not change, of the types it takes over: ApexClass InvoiceArchive and ApexPage InvoiceDetail. The org listed them with another id or date than in the first snapshot.',
    );
    expect(lines).toContain('The refresh holds what the whole snapshot holds (pass mark 4 of Phase 4).');
  });

  it('fails where the org reports a row of a class the refresh took over that the rows it kept lack (decision record 0179)', async () => {
    changed = await changedOrg();
    deploysSwap();
    // With the changed files, the Dependency API reports one more row of a class whose date did not move.
    const before = asIs.onDeploy;
    asIs.onDeploy = (...args) => {
      before?.(...args);
      mock.dependencies?.rows.push(
        dependencyRow(changed, ['ApexClass', 'InvoiceArchive'], ['CustomObject', 'Wick__c']),
      );
    };
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    const lines = shown(text());
    // The first answer gives the row, and shows that the rows the refresh kept of the class are not the org's.
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^Cross-check: the refresh is partial with (\d+) rows after \d+ requests, the whole snapshot whole with \1 rows after \d+ requests\.$/,
      ),
    );
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^::error::The refresh does not hold what the whole snapshot holds \(pass mark 4 of Phase 4\): the state of the cross-check, so that the run does not show that the two find the same\.$/,
      ),
    );
    // The second refresh keeps the rows of the class from the first whole snapshot, which holds the row.
    expect(lines).toContain('The second refresh holds what the second whole snapshot holds (pass mark 6 of the gate).');
  });

  it('says why the second snapshot did not refresh the first', async () => {
    changed = await changedOrg();
    const tmp = dirs.next();
    asIs.onDeploy = () => {
      mock.metadata = changed;
      // The first snapshot was taken by another version of OrgLens.
      const [folder = ''] = readdirSync(tmp);
      const store = openStore({ path: workspacePaths(join(tmp, folder)).databaseFile });
      try {
        store.run("UPDATE snapshot SET engine_version = '0.0.1' WHERE id = 1");
      } finally {
        store.close();
      }
    };
    changed.onDeploy = () => {
      mock.metadata = asIs;
    };
    const { log, text } = collected();
    await refreshOrg(log, { env: environment(), tmp, pollMs: 5 });
    expect(log.failed).toBe(true);
    expect(deploys(asIs, changed)).toEqual([true, false]);
    // The second refresh, of the whole snapshot, is held against the second whole snapshot all the same.
    const lines = shown(text());
    expect(lines.at(lines.indexOf('') + 1)).toBe(
      '::error::The second snapshot did not refresh the first: the snapshot before was taken by another version of OrgLens. Nothing is held against the whole snapshot.',
    );
    expect(lines).toContain('The second refresh holds what the second whole snapshot holds (pass mark 6 of the gate).');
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
    const { log, text } = collected();
    const tmp = dirs.next();
    const { abandoned } = await refreshOrg(log, { env: environment(), tmp, pollMs: 5, waitUntilMs: 500 });
    expect(log.failed).toBe(true);
    expect(abandoned).toHaveLength(1);
    expect(asIs.deploys).toEqual([]);
    expect(text()).toContain(
      '::error::The first snapshot did not end within 0 minutes of the start of the step. It was not waited for, so that the files are sent back in time.',
    );
    // The folder stays while the snapshot goes on, and goes once it ended.
    expect(readdirSync(tmp)).toHaveLength(1);
    release();
    await Promise.all(abandoned);
    await vi.waitFor(() => {
      expect(readdirSync(tmp)).toEqual([]);
    });
  });
});

describe('the refresh held against the whole snapshot', () => {
  const report = (
    status: string,
    types: [string, number][],
    analysis: { components: number; references: number } | null = { components: 10, references: 20 },
  ): CoverageReport =>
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
      analysis,
    }) as unknown as CoverageReport;
  const held = (files: [string, string][], takenOver: string[] = [], takenOverPaths: string[] = []): Held => ({
    files: new Map(files),
    takenOver: new Set(takenOver),
    takenOverPaths: new Set(takenOverPaths),
  });
  const compared = (
    components: [string, string][],
    more: { analysis?: string; notRead?: [string, string][] } = {},
  ): Compared => ({
    analysis: more.analysis ?? 'compared',
    components: components.map(([type, fullName]) => ({ type, fullName })),
    notRead: (more.notRead ?? []).map(([type, fullName]) => ({ type, fullName })),
  });
  const fixture = new Set(['ApexClass:InvoiceService', 'Profile:Billing_Clerk']);
  const types: [string, number][] = [
    ['ApexClass', 3],
    ['Profile', 3],
  ];

  it('blames the refresh where the first and the whole snapshot agree, and the org where they differ', () => {
    const log = publicLog(() => undefined);
    const { lines, faults, others } = heldAgainstWhole(
      log,
      {
        first: {
          report: report('complete', [...types, ['Layout', 1]]),
          held: held([
            ['classes/InvoiceService.cls', 'a'],
            ['classes/Other.cls', 'b'],
            ['profiles/Billing_Clerk.profile-meta.xml', 'C'],
            ['profiles/Secret.profile-meta.xml', 'x'],
            ['profiles/Hidden.profile-meta.xml', 'E'],
          ]),
        },
        refresh: {
          report: report('complete', [
            ['ApexClass', 3],
            ['Profile', 2],
            ['Layout', 1],
          ]),
          held: held(
            [
              ['classes/InvoiceService.cls', 'a'],
              ['classes/Other.cls', 'b'],
              ['profiles/Billing_Clerk.profile-meta.xml', 'c'],
              ['profiles/Secret.profile-meta.xml', 'd'],
              ['profiles/Hidden.profile-meta.xml', 'e'],
            ],
            ['ApexClass:InvoiceService', 'ApexClass:Other'],
            ['classes/InvoiceService.cls', 'classes/Other.cls'],
          ),
        },
        whole: {
          report: report('complete', [...types, ['Layout', 2]]),
          held: held([
            ['classes/InvoiceService.cls', 'A'],
            ['classes/Other.cls', 'b'],
            ['profiles/Billing_Clerk.profile-meta.xml', 'C'],
            ['profiles/Secret.profile-meta.xml', 'D'],
            ['profiles/Hidden.profile-meta.xml', 'E'],
          ]),
        },
      },
      {
        refresh: compared([
          ['ApexClass', 'InvoiceService'],
          ['Profile', 'Billing_Clerk'],
          ['Profile', 'Hidden'],
          ['Profile', 'Secret'],
        ]),
        org: compared([
          ['ApexClass', 'InvoiceService'],
          ['Profile', 'Secret'],
        ]),
      },
      fixture,
    );
    expect(lines).toEqual([
      'Files: the refresh holds 5, the whole snapshot 5. 4 paths differ in content or are held by one of them only: 1 of components the refresh took over, 2 that the first and the whole snapshot hold alike, 1 that the org handed out otherwise in the first and the whole snapshot.',
      'Coverage: 2 types differ from the whole snapshot: Layout and Profile.',
      'Status: the refresh is complete, the whole snapshot complete.',
      'Analysis: of the refresh 10 components and 20 references, of the whole snapshot 10 components and 20 references.',
      'Comparison: the org changed 2 components between the first and the whole snapshot: ApexClass InvoiceService, outside the fixture project Profile 1.',
      'Comparison: the engine finds 4 components that differ between the refresh and the whole snapshot: 1 the refresh took over, 2 both retrieved that the org did not change, 1 both retrieved that the org changed.',
    ]);
    // A profile that the first and the whole snapshot hold alike and the refresh does not is the refresh's fault, as
    // where the retrieve of the access components failed for it (decision record 0133).
    expect(faults).toEqual([
      'files of components the refresh took over: classes/InvoiceService.cls',
      'files that the first and the whole snapshot hold alike: profiles/Billing_Clerk.profile-meta.xml, 1 path outside the fixture project',
      'the coverage of Profile, which the first and the whole snapshot have alike',
      'components the refresh took over: ApexClass InvoiceService',
      'components both retrieved that the org did not change: Profile Billing_Clerk, outside the fixture project Profile 1',
    ]);
    expect(others).toEqual([
      'files the org handed out otherwise in the first and the whole snapshot: 1 path outside the fixture project',
      'the coverage of Layout, which the first and the whole snapshot differ in',
      'components both retrieved that the org changed: outside the fixture project Profile 1',
    ]);
    // A component outside the fixture project is counted by its type and not named.
    for (const name of ['Secret', 'Hidden']) expect([...lines, ...faults, ...others].join('\n')).not.toContain(name);
  });

  it('fails on the coverage of a type it takes over, another status, a missing analysis, analyses not compared and what one of them did not read', () => {
    const log = publicLog(() => undefined);
    const same = held([['classes/InvoiceService.cls', 'a']]);
    const { lines, faults, others } = heldAgainstWhole(
      log,
      {
        first: { report: report('complete', types), held: same },
        refresh: {
          report: report(
            'partial',
            [
              ['ApexClass', 2],
              ['Profile', 3],
            ],
            null,
          ),
          held: same,
        },
        whole: { report: report('complete', types), held: same },
      },
      {
        refresh: compared([], { analysis: 'notAnalysed', notRead: [['Profile', 'Secret']] }),
        org: compared([]),
      },
      fixture,
    );
    expect(lines.slice(1)).toEqual([
      'Coverage: 1 type differs from the whole snapshot: ApexClass.',
      'Status: the refresh is partial, the whole snapshot complete.',
      'Analysis: of the refresh nothing, since it was not analysed, of the whole snapshot 10 components and 20 references.',
      'Comparison: the org changed 0 components between the first and the whole snapshot.',
      'Comparison: the engine finds no component that differs between the refresh and the whole snapshot.',
      'Comparison: the analyses of the two were not held against each other.',
      'Comparison: 1 component is held by one of them and not read by the other.',
    ]);
    expect(faults).toEqual([
      'the coverage of ApexClass, which the refresh took over',
      'the status, so that the run does not show what the two hold alike',
      'the analysis, which one of them does not have',
      'the analyses, which the comparison did not hold against each other',
      'components one of them did not read: outside the fixture project Profile 1',
    ]);
    expect(others).toEqual([]);
  });

  it('fails where the analyses found other numbers and no component differs', () => {
    const log = publicLog(() => undefined);
    const same = held([['classes/InvoiceService.cls', 'a']]);
    const { faults } = heldAgainstWhole(
      log,
      {
        first: { report: report('complete', types), held: same },
        refresh: { report: report('complete', types, { components: 10, references: 19 }), held: same },
        whole: { report: report('complete', types), held: same },
      },
      { refresh: compared([]), org: compared([]) },
      fixture,
    );
    expect(faults).toEqual(['the number of components or references the analyses found, where no component differs']);
  });
});

describe('the cross-check of a refresh held against that of the whole snapshot (decision record 0179)', () => {
  const fixture = new Set(['ApexClass:InvoiceService', 'ApexClass:InvoiceArchive', 'Profile:Billing_Clerk']);
  const checked = (
    state: string,
    rows: [string, HeldRow][],
    missed: [string, string][] = [],
    queriesFailed = 0,
  ): { report: CoverageReport; rows: Map<string, HeldRow> } => ({
    report: {
      crossCheck: {
        state,
        rows: rows.length,
        requests: 7,
        queriesFailed,
        comparison: { missed: missed.map(([from, to]) => ({ from, to })) },
      },
    } as unknown as CoverageReport,
    rows: new Map(rows),
  });
  const row = (from: string | null, to: string | null, fromType = 'ApexClass'): HeldRow => ({
    fromType,
    ends: [from, to],
  });
  const org = (components: [string, string][]): Compared => ({
    analysis: 'compared',
    components: components.map(([type, fullName]) => ({ type, fullName })),
    notRead: [],
  });

  it('blames the refresh for a row or a pair one of them holds only, and the org where an end of it changed', () => {
    const log = publicLog(() => undefined);
    const { lines, faults, others } = crossChecksHeld(
      log,
      {
        refresh: checked(
          'whole',
          [
            ['a', row('ApexClass:invoiceservice', 'CustomObject:account')],
            ['b', row('ApexClass:invoicearchive', 'CustomObject:invoice__c')],
            ['c', row('ApexClass:secret', 'CustomObject:account')],
            // To a component the org changed, from one it did not: a row the refresh may have kept wrong.
            ['f', row('ApexClass:invoicearchive', 'ApexClass:hidden')],
          ],
          [['ApexClass:invoicearchive', 'CustomField:invoice__c.amount__c']],
        ),
        whole: checked(
          'whole',
          [
            ['a', row('ApexClass:invoiceservice', 'CustomObject:account')],
            ['d', row('ApexClass:invoiceservice', 'CustomObject:invoice__c')],
            ['e', row(null, 'CustomObject:account', 'Flow')],
          ],
          [
            ['ApexClass:hidden#method:run()', 'CustomObject:account'],
            ['ApexClass:invoicearchive', 'ApexClass:hidden'],
          ],
        ),
      },
      org([
        ['ApexClass', 'InvoiceService'],
        ['ApexClass', 'Hidden'],
      ]),
      fixture,
    );
    expect(lines).toEqual([
      'Cross-check: the refresh is whole with 4 rows after 7 requests, the whole snapshot whole with 3 rows after 7 requests.',
      'Cross-check: 5 rows of the Dependency API are held by one of them only: 4 from components the org did not change, 1 from a component it changed between the first and the whole snapshot.',
      'Cross-check: the refresh misses 1 pair, the whole snapshot 2; 3 pairs are missed by one of them only.',
    ]);
    // A component outside the fixture project is counted by the type of the row and never named.
    expect(faults).toEqual([
      'rows of the Dependency API one of them holds only, from ApexClass InvoiceArchive, outside the fixture project ApexClass 1, Flow 1',
      'pairs the cross-check of one of them misses only, from ApexClass InvoiceArchive',
    ]);
    expect(others).toEqual([
      'rows of the Dependency API one of them holds only, of components the org changed, from ApexClass InvoiceService',
      'pairs the cross-check of one of them misses only, of components the org changed, from outside the fixture project ApexClass 1',
    ]);
    for (const name of ['secret', 'hidden']) expect([...lines, ...faults, ...others].join('\n')).not.toContain(name);
  });

  it('fails on another state and where one of them was not cross-checked', () => {
    const log = publicLog(() => undefined);
    const same: [string, HeldRow][] = [['a', row('ApexClass:invoiceservice', 'CustomObject:account')]];
    expect(
      crossChecksHeld(log, { refresh: checked('partial', same), whole: checked('whole', same) }, org([]), fixture),
    ).toEqual({
      lines: [
        'Cross-check: the refresh is partial with 1 row after 7 requests, the whole snapshot whole with 1 row after 7 requests.',
        'Cross-check: 0 rows of the Dependency API are held by one of them only: 0 from components the org did not change, 0 from a component it changed between the first and the whole snapshot.',
        'Cross-check: the refresh misses 0 pairs, the whole snapshot 0; 0 pairs are missed by one of them only.',
      ],
      faults: ['the state of the cross-check, so that the run does not show that the two find the same'],
      others: [],
    });
    // Where a query of the org failed, the fault says so: a run again is what helps.
    expect(
      crossChecksHeld(
        log,
        { refresh: checked('whole', same), whole: checked('partial', same, [], 1) },
        org([]),
        fixture,
      ).faults,
    ).toEqual([
      'the state of the cross-check, as the org did not answer a query of one of them, so that the run does not show that the two find the same',
    ]);
    const notChecked = { report: { crossCheck: null } as unknown as CoverageReport, rows: new Map<string, HeldRow>() };
    expect(crossChecksHeld(log, { refresh: notChecked, whole: checked('whole', same) }, org([]), fixture)).toEqual({
      lines: ['Cross-check: the refresh was not cross-checked, the whole snapshot whole with 1 row after 7 requests.'],
      faults: ['the cross-check, which one of them does not have'],
      others: [],
    });
  });

  it('says what a refresh kept, or why it kept nothing', () => {
    const log = publicLog(() => undefined);
    const noted = (details: Record<string, unknown> | null): CoverageReport =>
      ({
        issues: details === null ? [] : [{ code: 'CROSS_CHECK_KEPT', details }],
      }) as unknown as CoverageReport;
    expect(
      keptLine(
        log,
        'The refresh',
        noted({ keptFrom: 1, rows: 12, components: 3, types: { ApexClass: 2, ApexPage: 1 }, why: null }),
      ),
    ).toEqual({
      line: 'The refresh kept 12 rows of the Dependency API of the snapshot it refreshes, of 3 components it took over (ApexClass 2, ApexPage 1), and held them against what the org gave.',
      components: 3,
    });
    expect(
      keptLine(log, 'The refresh', noted({ keptFrom: 1, rows: 0, components: 0, types: {}, why: 'none-whole' })),
    ).toEqual({
      line: 'The refresh kept no row of the Dependency API of the snapshot it refreshes: the snapshot it refreshes read the rows of none of the components it took over whole.',
      components: 0,
    });
    expect(keptLine(log, 'The refresh', noted(null))).toEqual({
      line: 'The refresh does not say whether it kept rows of the Dependency API.',
      components: 0,
    });
  });
});

describe('the parts of the time of a snapshot', () => {
  it('names the time from each event that is kept to the next, and from the last to the end', () => {
    const marks = [
      ['connected', 1_000],
      ['listing', 3_000],
      ['planned', 3_500],
      ['retrieved', 9_000],
      ['access', 20_000],
      ['flow-versions', 26_000],
      ['describing', 27_000],
      ['analysing', 30_000],
    ] as const;
    expect(partsOf(marks, 0, 41_000)).toBe(
      '1.0 s to open the workspace and log in, 2.0 s to list the org, 0.5 s to plan the chunks, store the listing and take over files, 16.5 s to retrieve the chunks, 6.0 s to retrieve the access components, translations and settings of profiles again, 1.0 s to retrieve the active versions of flows, 3.0 s to describe and list the objects and end the snapshot, 11.0 s to analyse and store',
    );
  });

  it('counts the whole time as opening and logging in where no event came', () => {
    expect(partsOf([], 0, 2_500)).toBe('2.5 s to open the workspace and log in');
  });
});

describe('what a refresh did with the four types that give access', () => {
  const fixture = new Set(fixtureComponents().map((one) => `${one.type}:${one.fullName}`));
  const line = (details: Record<string, unknown>): string =>
    accessLine(
      publicLog(() => undefined),
      'The refresh',
      details,
      fixture,
    );

  it('says that it took them over, or that the org lists none', () => {
    expect(line({ access: 'taken-over' })).toBe(
      'The refresh took over the profiles, permission sets, permission set groups and muting permission sets, and did not retrieve them again.',
    );
    expect(line({ access: 'none' })).toBe(
      'The refresh found none of the profiles, permission sets, permission set groups and muting permission sets in the org.',
    );
    expect(line({})).toBe(
      'The refresh does not say whether it took over the profiles, permission sets, permission set groups and muting permission sets.',
    );
  });

  it('says why it retrieved them, naming a component of the fixture project and counting any other by its type', () => {
    const why = (accessWhy: string, accessFirst: string): string =>
      line({ access: 'retrieved', accessWhy, accessFirst });
    const prefix =
      'The refresh retrieved the profiles, permission sets, permission set groups and muting permission sets again: ';
    expect(why('changed', 'Profile Billing_Clerk')).toBe(
      `${prefix}the org lists Profile Billing_Clerk with another id or date of change.`,
    );
    expect(why('changed', 'Profile Some_Profile_Of_The_Org')).toBe(
      `${prefix}the org lists a component of the type Profile outside the fixture project with another id or date of change.`,
    );
    expect(why('not-listed', 'CustomTab')).toBe(
      `${prefix}the org did not list the type CustomTab as it did for the snapshot it refreshes.`,
    );
    expect(why('added-or-removed', 'ApexClass InvoiceController')).toBe(
      `${prefix}the org lists ApexClass InvoiceController, which it did not list for the snapshot it refreshes, or no longer lists it, or lists it with another id or date.`,
    );
    expect(why('not-retrieved-before', 'MutingPermissionSet Invoice_No_Create')).toBe(
      `${prefix}the snapshot it refreshes did not retrieve them whole, or does not hold MutingPermissionSet Invoice_No_Create as the org lists it.`,
    );
    expect(why('retrieved-apart', 'ApexClass InvoiceBatch')).toBe(
      `${prefix}only one of the refresh and the snapshot it refreshes retrieved ApexClass InvoiceBatch, which they can give access to.`,
    );
    expect(why('retrieved-apart', 'CustomObject Wick__c')).toBe(
      `${prefix}only one of the refresh and the snapshot it refreshes retrieved a component of the type CustomObject outside the fixture project, which they can give access to.`,
    );
    expect(why('another', 'Profile Billing_Clerk')).toBe(
      'The refresh does not say whether it took over the profiles, permission sets, permission set groups and muting permission sets.',
    );
  });

  it('counts a component of the fixture project by its type where its name holds a word of the login', () => {
    const log = publicLog(() => undefined);
    log.forbid('clerk');
    expect(
      accessLine(
        log,
        'The refresh',
        { access: 'retrieved', accessWhy: 'changed', accessFirst: 'Profile Billing_Clerk' },
        fixture,
      ),
    ).toBe(
      'The refresh retrieved the profiles, permission sets, permission set groups and muting permission sets again: the org lists a component of the type Profile of the fixture project with another id or date of change.',
    );
  });
});
