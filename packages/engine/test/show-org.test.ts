/**
 * What is inside an object and a field of a snapshot of an org (decision record 0243): the fields that have no file are
 * those of the description the org gave for the snapshot, and of an object it did not describe those of the model of the
 * standard objects.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { workspacePaths } from '../src/api/layout.ts';
import { takeOrgSnapshot } from '../src/api/org-snapshot.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import type { OrgSource } from '../src/core/config/config.ts';
import type { ShownItem } from '../src/engines/view.ts';
import { openStore } from '../src/store/open.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import { metadataFromSource } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const ORG_ID = '00Dxx0000000001EAA';
const dirs = tempDirs();
let mock: MockOrg;

beforeAll(async () => {
  mock = await startMockOrg();
  mock.metadata = await metadataFromSource(join(FIXTURES_DIR, 'billing-sfdx', 'force-app'));
  mock.sessions.add('valid-session');
});
afterAll(async () => {
  await mock.close();
});
afterEach(async () => {
  await forgetCliLogins();
  dirs.cleanUp();
});

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'showing a component of an org with %s',
  (name, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: name };

    async function snapshotOfOrg(): Promise<Workspace> {
      await seedCliLogin({
        username: 'zoe@example.com',
        alias: 'main',
        orgId: ORG_ID,
        instanceUrl: mock.url,
        accessToken: 'valid-session',
      });
      const root = dirs.next();
      writeFileSync(
        join(root, 'orglens.toml'),
        `schema_version = 1\n\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\n`,
      );
      mkdirSync(join(root, '.orglens'));
      const workspace = await openWorkspace({ root, env });
      const source = (await workspace.sources.list()).find((one) => one.name === 'prod') as OrgSource;
      await takeOrgSnapshot({
        paths: workspacePaths(root),
        source,
        linked: undefined,
        env,
        openStore: () => openStore({ path: join(root, '.orglens', 'orglens.db'), driver }),
        crossCheck: false,
        tuning: { pollFirstMs: 5 },
      });
      return workspace;
    }

    it('says what the org described, and what it did not', async () => {
      const workspace = await snapshotOfOrg();
      const fieldsOf = async (object: string): Promise<ReadonlyMap<string, ShownItem['attributes']>> => {
        const [shown] = (await workspace.show('prod', object, { only: 'fields' })).shown;
        return new Map(shown?.sections[0]?.items.map((field) => [field.name, field.attributes]));
      };

      const invoice = await fieldsOf('Invoice__c');
      expect(invoice.get('Amount__c')).toMatchObject({ type: 'Currency', from: ['file'] });
      expect(invoice.get('OwnerId')).toMatchObject({ type: 'reference', label: null, from: ['org'] });
      const account = await fieldsOf('Account');
      expect(account.get('Tier__c')).toMatchObject({ type: 'Picklist', from: ['file'] });
      expect(account.get('ParentId')).toMatchObject({ type: 'reference', referenceTo: ['Account'], from: ['org'] });
      // The org described the object, so a standard field it did not name is none, whatever the model says.
      expect(account.has('Jigsaw')).toBe(false);
      expect(await workspace.show('prod', 'Account.ParentId')).toMatchObject({
        shown: [{ name: 'Account.ParentId', attributes: { from: ['org'] } }],
      });
      await expect(workspace.show('prod', 'Account.Jigsaw')).rejects.toMatchObject({ code: 'COMPONENT_NOT_FOUND' });

      // The org lists the object, and was not asked to describe it. One it does not list is not shown.
      expect(await workspace.show('prod', 'Opportunity.StageName')).toMatchObject({
        inSnapshot: false,
        shown: [{ name: 'Opportunity.StageName', attributes: { type: 'picklist', from: ['standard-model'] } }],
      });
      await expect(workspace.show('prod', 'Campaign')).rejects.toMatchObject({ code: 'COMPONENT_NOT_FOUND' });
    });
  },
);
