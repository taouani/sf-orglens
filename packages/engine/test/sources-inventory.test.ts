import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RegistryAccess } from '@salesforce/source-deploy-retrieve';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OrgSource } from '../src/core/config/config.ts';
import {
  membersOf,
  partsWithOwnFiles,
  planChunks,
  RETRIEVE_DEPENDENT_PARTS,
  RETRIEVE_DEPENDENT_TYPES,
  splitMembers,
} from '../src/sources/chunks.ts';
import { takeInventory, type Inventory } from '../src/sources/inventory.ts';
import {
  metadataApi,
  MetadataRequestError,
  type DescribedType,
  type ListedComponent,
  type MetadataApi,
} from '../src/sources/metadata-api.ts';
import { connectToOrg } from '../src/sources/org.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import { metadataFromSource } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';

const FIXTURE = join(import.meta.dirname, '../../../fixtures/billing-sfdx/force-app');

const type = (name: string, fields: Partial<DescribedType> = {}): DescribedType => ({
  name,
  inFolder: false,
  children: [],
  directory: null,
  ...fields,
});

const item = (ofType: string, fullName: string): ListedComponent => ({
  type: ofType,
  fullName,
  id: null,
  lastModifiedAt: null,
  namespacePrefix: null,
  manageableState: null,
});

/** An org that describes the types and lists the names it is given, by type or by `Type/folder`. */
function fakeApi(
  described: readonly DescribedType[],
  listed: Readonly<Record<string, readonly string[] | MetadataRequestError>>,
): MetadataApi & { asked: string[] } {
  const asked: string[] = [];
  return {
    apiVersion: '66.0',
    asked,
    describe: () => Promise.resolve([...described]),
    list: (ofType, folder) => {
      const key = folder === undefined ? ofType : `${ofType}/${folder}`;
      asked.push(key);
      const answer = listed[key] ?? [];
      if (answer instanceof MetadataRequestError) return Promise.reject(answer);
      return Promise.resolve(answer.map((fullName) => item(ofType, fullName)));
    },
    startRetrieve: () => Promise.reject(new Error('not used')),
    retrieveState: () => Promise.reject(new Error('not used')),
    close: () => Promise.resolve(),
  };
}

const names = (inventory: Inventory): string[] => inventory.items.map((one) => `${one.type}:${one.fullName}`);

describe('the inventory of an org', () => {
  it('lists every type the org describes, and the parts of a type as types of their own', async () => {
    const api = fakeApi([type('ApexClass'), type('CustomObject', { children: ['CustomField', 'ValidationRule'] })], {
      ApexClass: ['B', 'A'],
      CustomObject: ['Invoice__c'],
      CustomField: ['Invoice__c.Amount__c', 'Account.Tier__c'],
    });
    const inventory = await takeInventory(api);
    expect(inventory.types).toEqual([
      { type: 'ApexClass', role: 'top', of: null, listing: 'ok', reason: null, code: null },
      { type: 'CustomField', role: 'part', of: 'CustomObject', listing: 'ok', reason: null, code: null },
      { type: 'CustomObject', role: 'top', of: null, listing: 'ok', reason: null, code: null },
      { type: 'ValidationRule', role: 'part', of: 'CustomObject', listing: 'ok', reason: null, code: null },
    ]);
    expect(names(inventory)).toEqual([
      'ApexClass:A',
      'ApexClass:B',
      'CustomField:Account.Tier__c',
      'CustomField:Invoice__c.Amount__c',
      'CustomObject:Invoice__c',
    ]);
    expect(api.asked.sort()).toEqual(['ApexClass', 'CustomField', 'CustomObject', 'ValidationRule']);
    expect(inventory.requests).toBe(5);
  });

  it('records a type the org refuses to list as failed, with what the org said, and never as empty', async () => {
    const api = fakeApi([type('ApexClass'), type('Flow')], {
      ApexClass: ['A'],
      Flow: new MetadataRequestError('refused', 'INVALID_TYPE', 'Cannot use: Flow in this organization'),
    });
    const inventory = await takeInventory(api);
    expect(inventory.types).toEqual([
      { type: 'ApexClass', role: 'top', of: null, listing: 'ok', reason: null, code: null },
      {
        type: 'Flow',
        role: 'top',
        of: null,
        listing: 'failed',
        reason: 'INVALID_TYPE: Cannot use: Flow in this organization',
        code: 'INVALID_TYPE',
      },
    ]);
    expect(names(inventory)).toEqual(['ApexClass:A']);
  });

  it('does not ask for a type that is left out, nor for its parts and its folders', async () => {
    const api = fakeApi(
      [
        type('ApexClass'),
        type('Report', { inFolder: true }),
        type('SharingRules', { children: ['SharingCriteriaRule', 'SharingOwnerRule'] }),
        type('StandardValueSet'),
        type('StaticResource'),
      ],
      {
        ApexClass: ['A'],
        ReportFolder: ['Sales'],
        'Report/Sales': ['Sales/Pipeline'],
        SharingRules: ['Account'],
        SharingCriteriaRule: ['Account.Big'],
        StaticResource: ['Logo'],
      },
    );
    const exclude = ['StandardValueSet', 'SharingRules', 'Report', 'Report'];
    const inventory = await takeInventory(api, { exclude });
    const reason = 'The configuration leaves this type out (exclude_types).';
    const withIt = (by: string): string =>
      `The configuration leaves the type ${by} out (exclude_types), and this type with it.`;
    expect(inventory.types).toEqual([
      { type: 'ApexClass', role: 'top', of: null, listing: 'ok', reason: null, code: null },
      { type: 'Report', role: 'top', of: null, listing: 'excluded', reason, code: null },
      { type: 'ReportFolder', role: 'folder', of: 'Report', listing: 'excluded', reason: withIt('Report'), code: null },
      {
        type: 'SharingCriteriaRule',
        role: 'part',
        of: 'SharingRules',
        listing: 'excluded',
        reason: withIt('SharingRules'),
        code: null,
      },
      {
        type: 'SharingOwnerRule',
        role: 'part',
        of: 'SharingRules',
        listing: 'excluded',
        reason: withIt('SharingRules'),
        code: null,
      },
      { type: 'SharingRules', role: 'top', of: null, listing: 'excluded', reason, code: null },
      // Left out by the configuration, which says more than that Salesforce never lists it.
      { type: 'StandardValueSet', role: 'top', of: null, listing: 'excluded', reason, code: null },
      { type: 'StaticResource', role: 'top', of: null, listing: 'ok', reason: null, code: null },
    ]);
    expect(inventory.notExcluded).toEqual([]);
    expect(names(inventory)).toEqual(['ApexClass:A', 'StaticResource:Logo']);
    // The org was asked for the two types that are read, and for nothing else.
    expect(api.asked.sort()).toEqual(['ApexClass', 'StaticResource']);
    expect(inventory.requests).toBe(3);
    expect(planChunks(inventory).flat()).toEqual([
      { type: 'ApexClass', fullName: 'A' },
      { type: 'StaticResource', fullName: 'Logo' },
    ]);

    // A part or a folder type that is named beside its owner goes with it, and is not said to be read. The part
    // comes before its owner in the order of the names.
    const beside = await takeInventory(api, { exclude: [...exclude, 'ReportFolder', 'SharingOwnerRule'] });
    expect(beside.notExcluded).toEqual([]);
    expect(beside.types).toEqual(inventory.types);
  });

  it('reads a type it is asked to leave out and cannot: one the org does not have, a part, a folder type', async () => {
    const api = fakeApi(
      [
        type('CustomObject', { children: ['CustomField', 'ListView'] }),
        type('Report', { inFolder: true }),
        type('Bundle', { children: ['CustomLabel'] }),
      ],
      {
        CustomObject: ['Invoice__c'],
        ListView: ['Invoice__c.All'],
        ReportFolder: ['Sales'],
        'Report/Sales': ['Sales/Pipeline'],
        Bundle: ['One'],
      },
    );
    const inventory = await takeInventory(api, { exclude: ['Reprot', 'ReportFolder', 'ListView', 'Bundle'] });
    expect(inventory.notExcluded).toEqual([
      // A type that holds a part of the logic tier is not left out. No type of Salesforce is known to be one.
      { type: 'Bundle', reason: 'logic-part', of: 'CustomLabel' },
      { type: 'ListView', reason: 'part', of: 'CustomObject' },
      { type: 'ReportFolder', reason: 'folder', of: 'Report' },
      { type: 'Reprot', reason: 'unknown', of: null },
    ]);
    expect(inventory.types.filter((one) => one.listing !== 'ok')).toEqual([]);
    expect(names(inventory)).toEqual([
      'Bundle:One',
      'CustomObject:Invoice__c',
      'ListView:Invoice__c.All',
      'Report:Sales/Pipeline',
      'ReportFolder:Sales',
    ]);
    expect((await takeInventory(api)).notExcluded).toEqual([]);
  });

  it('does not leave a type of the logic tier out, also when the reader of the configuration did not refuse it', async () => {
    const api = fakeApi([type('ApexClass'), type('StaticResource')], { ApexClass: ['A'], StaticResource: ['Logo'] });
    const inventory = await takeInventory(api, { exclude: ['ApexClass', 'StaticResource'] });
    expect(inventory.notExcluded).toEqual([{ type: 'ApexClass', reason: 'logic', of: null }]);
    expect(inventory.types.map((one) => [one.type, one.listing])).toEqual([
      ['ApexClass', 'ok'],
      ['StaticResource', 'excluded'],
    ]);
    expect(names(inventory)).toEqual(['ApexClass:A']);
  });

  it('lists the folders of a folder type, then each folder, and the folder for what is in none', async () => {
    const api = fakeApi([type('Report', { inFolder: true }), type('EmailTemplate', { inFolder: true })], {
      ReportFolder: ['Sales', 'Finance'],
      'Report/Sales': ['Sales/Pipeline'],
      'Report/Finance': ['Finance/Overdue'],
      'Report/unfiled$public': ['unfiled$public/Mine'],
      EmailFolder: ['Billing'],
      'EmailTemplate/Billing': ['Billing/Reminder'],
    });
    const inventory = await takeInventory(api);
    expect(api.asked.slice(0, 3).sort()).toEqual(['EmailFolder', 'EmailTemplateFolder', 'ReportFolder']);
    expect(api.asked.slice(3).sort()).toEqual([
      'EmailTemplate/Billing',
      'EmailTemplate/unfiled$public',
      'Report/Finance',
      'Report/Sales',
      'Report/unfiled$public',
    ]);
    expect(inventory.types.map((one) => `${one.type} ${one.role} ${one.of ?? '-'}`)).toEqual([
      'EmailFolder folder EmailTemplate',
      'EmailTemplate top -',
      'Report top -',
      'ReportFolder folder Report',
    ]);
    expect(names(inventory)).toEqual([
      'EmailFolder:Billing',
      'EmailTemplate:Billing/Reminder',
      'Report:Finance/Overdue',
      'Report:Sales/Pipeline',
      'Report:unfiled$public/Mine',
      'ReportFolder:Finance',
      'ReportFolder:Sales',
    ]);
  });

  it('lists the folders of email templates under their second name too, as folders of the first (record 0227)', async () => {
    // An org lists the folders of Lightning email templates only where it is asked for `EmailTemplateFolder`, and
    // there the folder of what is in no folder as well.
    const api = fakeApi([type('EmailTemplate', { inFolder: true })], {
      EmailFolder: ['Billing'],
      EmailTemplateFolder: ['Notices', 'unfiled$public', 'Ledger'],
      'EmailTemplate/Billing': ['Billing/Reminder'],
      'EmailTemplate/Notices': ['Notices/Receipt_Note_1700000000001'],
      'EmailTemplate/unfiled$public': ['unfiled$public/Loose'],
    });
    const seen: string[] = [];
    const inventory = await takeInventory(api, {
      concurrency: 1,
      onProgress: (done, total) => seen.push(`${String(done)}/${String(total)}`),
    });
    // The first name is asked first, and each folder once, also the one of what is in none.
    expect(api.asked).toEqual([
      'EmailFolder',
      'EmailTemplateFolder',
      'EmailTemplate/Billing',
      'EmailTemplate/Ledger',
      'EmailTemplate/Notices',
      'EmailTemplate/unfiled$public',
    ]);
    expect(seen).toEqual(['1/2', '2/2', '3/6', '4/6', '5/6', '6/6']);
    expect(inventory.requests).toBe(7);
    // The second name is no type: its folders are of the first, and the folder of what is in none is no component.
    expect(inventory.types.map((one) => `${one.type} ${one.role} ${one.of ?? '-'} ${one.listing}`)).toEqual([
      'EmailFolder folder EmailTemplate ok',
      'EmailTemplate top - ok',
    ]);
    expect(names(inventory)).toEqual([
      'EmailFolder:Billing',
      'EmailFolder:Ledger',
      'EmailFolder:Notices',
      'EmailTemplate:Billing/Reminder',
      'EmailTemplate:Notices/Receipt_Note_1700000000001',
      'EmailTemplate:unfiled$public/Loose',
    ]);
    // A folder becomes a member of a retrieve under the type of what it holds, under either name.
    expect(membersOf(inventory).map(({ member }) => `${member.type}:${member.fullName}`)).toEqual([
      'EmailTemplate:Billing',
      'EmailTemplate:Billing/Reminder',
      'EmailTemplate:Ledger',
      'EmailTemplate:Notices',
      'EmailTemplate:Notices/Receipt_Note_1700000000001',
      'EmailTemplate:unfiled$public/Loose',
    ]);
  });

  it('keeps the entry of the first name where an org lists a folder of email templates under both', async () => {
    const fake = fakeApi([type('EmailTemplate', { inFolder: true })], {
      EmailFolder: ['Billing'],
      EmailTemplateFolder: ['Billing', 'Notices'],
    });
    // The answer to the first name takes longer than the one to the second: the first name is asked first all the
    // same, and its answer is awaited before the second name is asked.
    const api: MetadataApi & { asked: string[] } = {
      ...fake,
      list: async (ofType, folder) => {
        const listed = await fake.list(ofType, folder);
        if (ofType === 'EmailFolder') await new Promise((resolve) => setTimeout(resolve, 20));
        return listed.map((one) => ({ ...one, id: `id of ${ofType} ${one.fullName}` }));
      },
    };
    const inventory = await takeInventory(api, { concurrency: 8 });
    expect(inventory.items.map((one) => `${one.type}:${one.fullName} ${one.id ?? '-'}`)).toEqual([
      'EmailFolder:Billing id of EmailFolder Billing',
      'EmailFolder:Notices id of EmailTemplateFolder Notices',
    ]);
    // The templates of the folder that both name are listed once.
    expect(api.asked.filter((asked) => asked === 'EmailTemplate/Billing')).toHaveLength(1);
  });

  it('keeps the folder of what is in no folder where an org lists it under the first name, as it did', async () => {
    // The test org lists it so, and it is listed and not handed out. The second name adds no such component.
    const both = fakeApi([type('EmailTemplate', { inFolder: true })], {
      EmailFolder: ['Billing', 'unfiled$public'],
      EmailTemplateFolder: ['Notices', 'unfiled$public'],
    });
    expect(names(await takeInventory(both))).toEqual([
      'EmailFolder:Billing',
      'EmailFolder:Notices',
      'EmailFolder:unfiled$public',
    ]);
    const second = fakeApi([type('EmailTemplate', { inFolder: true })], {
      EmailFolder: ['Billing'],
      EmailTemplateFolder: ['Notices', 'unfiled$public'],
    });
    expect(names(await takeInventory(second))).toEqual(['EmailFolder:Billing', 'EmailFolder:Notices']);
    // What lies in no folder is listed once in either case.
    for (const api of [both, second]) {
      expect(api.asked.filter((asked) => asked === 'EmailTemplate/unfiled$public')).toHaveLength(1);
    }
  });

  it('takes an org that does not know the second name of the folders of email templates to have none', async () => {
    for (const said of ['Unknown type:EmailTemplateFolder', 'Cannot use: EmailTemplateFolder in this organization']) {
      const seen: string[] = [];
      const api = fakeApi([type('EmailTemplate', { inFolder: true })], {
        EmailFolder: ['Billing'],
        EmailTemplateFolder: new MetadataRequestError('refused', 'INVALID_TYPE', said),
        'EmailTemplate/Billing': ['Billing/Reminder'],
      });
      const inventory = await takeInventory(api, {
        onProgress: (done, total) => seen.push(`${String(done)}/${String(total)}`),
      });
      expect(inventory.types).toEqual([
        { type: 'EmailFolder', role: 'folder', of: 'EmailTemplate', listing: 'ok', reason: null, code: null },
        { type: 'EmailTemplate', role: 'top', of: null, listing: 'ok', reason: null, code: null },
      ]);
      expect(names(inventory)).toEqual(['EmailFolder:Billing', 'EmailTemplate:Billing/Reminder']);
      // The request counts, and so does its step of the progress.
      expect(inventory.requests).toBe(5);
      expect(seen).toEqual(['1/2', '2/2', '3/4', '4/4']);
    }
  });

  it('marks the folders of email templates as failed where the org refuses their second name', async () => {
    const refused = new MetadataRequestError('refused', 'UNKNOWN_EXCEPTION', 'An unexpected error occurred.');
    const api = fakeApi([type('EmailTemplate', { inFolder: true })], {
      EmailFolder: ['Billing'],
      EmailTemplateFolder: refused,
      'EmailTemplate/Billing': ['Billing/Reminder'],
    });
    const inventory = await takeInventory(api);
    // Nothing says that the org has no such folders, so the templates may be more than those that are listed.
    expect(inventory.types).toEqual([
      {
        type: 'EmailFolder',
        role: 'folder',
        of: 'EmailTemplate',
        listing: 'failed',
        reason: 'Listed as EmailTemplateFolder: UNKNOWN_EXCEPTION: An unexpected error occurred.',
        code: 'UNKNOWN_EXCEPTION',
      },
      {
        type: 'EmailTemplate',
        role: 'top',
        of: null,
        listing: 'failed',
        reason:
          'Its folders could not be listed: Listed as EmailTemplateFolder: UNKNOWN_EXCEPTION: An unexpected error occurred.',
        code: 'UNKNOWN_EXCEPTION',
      },
    ]);
    // What the first name gave is read all the same.
    expect(names(inventory)).toEqual(['EmailFolder:Billing', 'EmailTemplate:Billing/Reminder']);
  });

  it('takes the second name of the folders of email templates for no type where the org describes it', async () => {
    const api = fakeApi([type('EmailTemplateFolder'), type('EmailTemplate', { inFolder: true })], {
      EmailTemplateFolder: ['Notices'],
    });
    const inventory = await takeInventory(api);
    expect(api.asked.filter((asked) => asked === 'EmailTemplateFolder')).toHaveLength(1);
    expect(inventory.types.map((one) => `${one.type} ${one.role}`)).toEqual([
      'EmailFolder folder',
      'EmailTemplate top',
    ]);
    expect(names(inventory)).toEqual(['EmailFolder:Notices']);
    // Where the org describes both names as types of their own, in either order, the second is none either.
    for (const described of [
      [type('EmailFolder'), type('EmailTemplateFolder')],
      [type('EmailTemplateFolder'), type('EmailFolder')],
    ]) {
      const both = fakeApi(described, { EmailFolder: ['Billing'], EmailTemplateFolder: ['Notices'] });
      const taken = await takeInventory(both);
      expect(taken.types.map((one) => `${one.type} ${one.role}`)).toEqual(['EmailFolder top']);
      expect(names(taken)).toEqual(['EmailFolder:Billing', 'EmailFolder:Notices']);
      expect(both.asked).toEqual(['EmailFolder', 'EmailTemplateFolder']);
    }
    // Where the org describes no type that lies in such folders, the name is a type as any other.
    const alone = await takeInventory(fakeApi([type('EmailTemplateFolder')], { EmailTemplateFolder: ['Notices'] }));
    expect(alone.types.map((one) => `${one.type} ${one.role}`)).toEqual(['EmailTemplateFolder top']);
    expect(names(alone)).toEqual(['EmailTemplateFolder:Notices']);
  });

  it('takes the type of the folders for a folder type also when the org describes it on its own', async () => {
    const api = fakeApi([type('ReportFolder'), type('Report', { inFolder: true })], {
      ReportFolder: ['Sales'],
      'Report/Sales': ['Sales/Pipeline'],
    });
    const inventory = await takeInventory(api);
    expect(inventory.types.map((one) => `${one.type} ${one.role} ${one.of ?? '-'}`)).toEqual([
      'Report top -',
      'ReportFolder folder Report',
    ]);
    expect(api.asked).toContain('Report/Sales');
    expect(names(inventory)).toContain('Report:Sales/Pipeline');
    // The folder is asked for under the type of what it holds.
    expect(membersOf(inventory).map(({ member }) => `${member.type}:${member.fullName}`)).toEqual([
      'Report:Sales',
      'Report:Sales/Pipeline',
    ]);
  });

  it('marks a folder type as failed if one of its folders or the list of its folders could not be read', async () => {
    const refused = new MetadataRequestError('refused', 'INSUFFICIENT_ACCESS', 'insufficient access rights');
    const one = await takeInventory(
      fakeApi([type('Report', { inFolder: true })], {
        ReportFolder: ['Sales', 'Finance'],
        'Report/Sales': ['Sales/Pipeline'],
        'Report/Finance': refused,
      }),
    );
    expect(one.types.find((entry) => entry.type === 'Report')).toMatchObject({
      listing: 'failed',
      reason: 'Folder Finance: INSUFFICIENT_ACCESS: insufficient access rights',
      code: 'INSUFFICIENT_ACCESS',
    });
    expect(names(one)).toContain('Report:Sales/Pipeline');

    const all = await takeInventory(fakeApi([type('Dashboard', { inFolder: true })], { DashboardFolder: refused }));
    expect(all.types.map((entry) => `${entry.type} ${entry.listing}`)).toEqual([
      'Dashboard failed',
      'DashboardFolder failed',
    ]);
    expect(all.types[0]?.reason).toBe(
      'Its folders could not be listed: INSUFFICIENT_ACCESS: insufficient access rights',
    );
  });

  it('does not ask for a type Salesforce never lists, and says so', async () => {
    const api = fakeApi([type('StandardValueSet')], {});
    const inventory = await takeInventory(api);
    expect(api.asked).toEqual([]);
    expect(inventory.types).toEqual([
      {
        type: 'StandardValueSet',
        role: 'top',
        of: null,
        listing: 'unlistable',
        reason: 'Salesforce does not list standard value sets. They are not read yet.',
        code: null,
      },
    ]);
  });

  it('gives up when the org cannot be reached, does not accept the session, or refuses whatever is asked', async () => {
    for (const error of [
      new MetadataRequestError('unreachable', 'TIMEOUT', 'The org did not answer in time.'),
      new MetadataRequestError('session', 'INVALID_SESSION_ID', 'The org does not accept the session.'),
      new MetadataRequestError('refused', 'REQUEST_LIMIT_EXCEEDED', 'TotalRequests Limit exceeded.'),
    ]) {
      const api = fakeApi(
        Array.from({ length: 30 }, (_, index) => type(`Type${String(index).padStart(2, '0')}`)),
        { Type03: error },
      );
      await expect(takeInventory(api, { concurrency: 2 })).rejects.toBe(error);
      // The listings that had not started are not started.
      expect(api.asked.length).toBeLessThan(10);
    }
  });

  it('gives up when the org refuses most of the listings, whatever its reason, and not when it refuses a few', async () => {
    const types = Array.from({ length: 12 }, (_, index) => type(`Type${String(index).padStart(2, '0')}`));
    const refused = (index: number): MetadataRequestError =>
      new MetadataRequestError('refused', 'UNKNOWN_EXCEPTION', `An unexpected error occurred (${String(index)}).`);
    const listed = (count: number): Record<string, MetadataRequestError> =>
      Object.fromEntries(Array.from({ length: count }, (_, index) => [types[index]?.name ?? '', refused(index)]));

    // Half of the listings: each is the failure of its type.
    const half = await takeInventory(fakeApi(types, listed(6)), { concurrency: 1 });
    expect(half.types.filter((one) => one.listing === 'failed')).toHaveLength(6);

    // More than half: it is not about the types.
    const error = await takeInventory(fakeApi(types, listed(7)), { concurrency: 1 }).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(MetadataRequestError);
    expect(error).toMatchObject({
      kind: 'refused',
      code: 'UNKNOWN_EXCEPTION',
      message: 'An unexpected error occurred (0). The org refused 7 of 12 requests for the components of a type.',
    });

    // An org with few types: every refusal is taken as the failure of its type.
    const few = await takeInventory(fakeApi(types.slice(0, 9), listed(9)), { concurrency: 1 });
    expect(few.types.every((one) => one.listing === 'failed')).toBe(true);

    // An org that does not know the second name of the folders of email templates refuses nothing by that: with six
    // refusals of twelve listings beside it, each is still the failure of its type.
    const unknown = new MetadataRequestError('refused', 'INVALID_TYPE', 'Unknown type:EmailTemplateFolder');
    const withFolders = await takeInventory(
      fakeApi([...types.slice(0, 9), type('EmailTemplate', { inFolder: true })], {
        ...listed(6),
        EmailTemplateFolder: unknown,
      }),
      { concurrency: 1 },
    );
    expect(withFolders.requests).toBe(13);
    expect(withFolders.types.filter((one) => one.listing === 'failed')).toHaveLength(6);

    // Nor is it what the org said first: the folders are asked for before the eight types that are refused here.
    const first = await takeInventory(
      fakeApi([type('EmailTemplate', { inFolder: true }), ...types.slice(0, 9)], {
        ...listed(8),
        EmailTemplateFolder: unknown,
      }),
      { concurrency: 1 },
    ).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(first).toMatchObject({
      code: 'UNKNOWN_EXCEPTION',
      message: 'An unexpected error occurred (0). The org refused 8 of 12 requests for the components of a type.',
    });
  });

  it('reports its progress', async () => {
    const seen: string[] = [];
    await takeInventory(fakeApi([type('ApexClass'), type('Report', { inFolder: true })], { ReportFolder: ['Sales'] }), {
      concurrency: 1,
      onProgress: (done, total) => seen.push(`${String(done)}/${String(total)}`),
    });
    expect(seen).toEqual(['1/2', '2/2', '3/4', '4/4']);
  });
});

describe('the plan of a retrieve', () => {
  const inventory = (
    described: readonly DescribedType[],
    listed: Record<string, readonly string[]>,
  ): Promise<Inventory> => takeInventory(fakeApi(described, listed));

  it('names every component of a type that is retrieved by its own name, and no part', async () => {
    const plan = planChunks(
      await inventory([type('ApexClass'), type('CustomObject', { children: ['CustomField'] })], {
        ApexClass: ['B', 'A'],
        CustomObject: ['Invoice__c'],
        CustomField: ['Invoice__c.Amount__c'],
      }),
    );
    expect(plan).toEqual([
      [
        { type: 'ApexClass', fullName: 'A' },
        { type: 'ApexClass', fullName: 'B' },
        { type: 'CustomObject', fullName: 'Invoice__c' },
      ],
    ]);
  });

  it('names the parent of a part the org lists without its parent, such as a standard object', async () => {
    const members = membersOf(
      await inventory(
        [type('CustomObject', { children: ['CustomField'] }), type('CustomLabels', { children: ['CustomLabel'] })],
        {
          CustomObject: ['Invoice__c'],
          CustomField: ['Account.Tier__c', 'Account.Region__c', 'Invoice__c.Amount__c'],
          CustomLabels: ['CustomLabels'],
          CustomLabel: ['Greeting'],
        },
      ),
    );
    expect(members).toEqual([
      { member: { type: 'CustomLabels', fullName: 'CustomLabels' }, weight: 2, bytes: 0, measured: false },
      { member: { type: 'CustomObject', fullName: 'Account' }, weight: 4, bytes: 0, measured: false },
      { member: { type: 'CustomObject', fullName: 'Invoice__c' }, weight: 3, bytes: 0, measured: false },
    ]);
  });

  it('names a folder under the type of what it holds', async () => {
    const members = membersOf(
      await inventory([type('Report', { inFolder: true })], {
        ReportFolder: ['Sales'],
        'Report/Sales': ['Sales/Pipeline'],
      }),
    );
    expect(members.map(({ member }) => `${member.type}:${member.fullName}`)).toEqual([
      'Report:Sales',
      'Report:Sales/Pipeline',
    ]);
  });

  it('fills a chunk up to the weight, in an order that is the same every time', async () => {
    const classes = Array.from({ length: 25 }, (_, index) => `C${String(index).padStart(2, '0')}`);
    const listed = await inventory([type('ApexClass'), type('StaticResource')], {
      ApexClass: classes,
      StaticResource: ['Big'],
    });
    const plan = planChunks(listed, 20);
    expect(plan.map((chunk) => chunk.length)).toEqual([10, 10, 5, 1]);
    expect(plan.flat().map((member) => member.fullName)).toEqual([...classes, 'Big']);
    expect(planChunks(listed, 20)).toEqual(plan);
    expect(planChunks(await inventory([], {}))).toEqual([]);
  });

  it('weighs a member by what it came back with in the snapshot before, with its parts, and estimates the rest', async () => {
    const listed = await inventory(
      [type('ApexClass'), type('CustomObject', { children: ['CustomField'] }), type('Profile'), type('StaticResource')],
      {
        ApexClass: ['A', 'B'],
        CustomObject: ['Invoice__c'],
        CustomField: ['Invoice__c.Amount__c', 'Account.Tier__c', 'Invoice__c.Taper__c'],
        Profile: ['Clerk', 'Teller'],
        StaticResource: ['Lantern'],
      },
    );
    const row = (type: string, fullName: string, files: number, bytes: number, listed = true) => ({
      type,
      fullName,
      listed,
      files,
      bytes,
    });
    const members = membersOf(listed, [
      row('ApexClass', 'A', 2, 100),
      row('ApexClass', 'Ancien', 2, 100),
      row('CustomObject', 'Invoice__c', 1, 300),
      row('CustomField', 'Invoice__c.Amount__c', 1, 200),
      // Parts and a parent that came back with what was asked for without being listed, such as a standard field.
      row('CustomField', 'Invoice__c.Name', 1, 50, false),
      // The org lists it now: it weighs once.
      row('CustomField', 'Invoice__c.Taper__c', 1, 25, false),
      row('CustomObject', 'Account', 1, 400, false),
      row('CustomField', 'Account.Name', 1, 60, false),
      row('CustomField', 'Hinged__c.Name', 1, 70, false),
      // A part the org listed then and does not list now is gone: it weighs nothing.
      row('CustomField', 'Invoice__c.Spark__c', 1, 999),
      row('Profile', 'Clerk', 1, 5_000),
      // A zip archive that the Salesforce library unpacked weighs no more than its estimate.
      row('StaticResource', 'Lantern', 2_000, 9_000_000),
    ]);
    expect(members.map(({ member, ...weight }) => [`${member.type}:${member.fullName}`, weight])).toEqual([
      ['ApexClass:A', { weight: 2, bytes: 100, measured: true }],
      ['ApexClass:B', { weight: 2, bytes: 0, measured: false }],
      // Its own file, the field the org lists now, which was not measured, and the standard field.
      ['CustomObject:Account', { weight: 3, bytes: 460, measured: true }],
      ['CustomObject:Invoice__c', { weight: 4, bytes: 575, measured: true }],
      ['Profile:Clerk', { weight: 1, bytes: 5_000, measured: true }],
      ['Profile:Teller', { weight: 20, bytes: 0, measured: false }],
      ['StaticResource:Lantern', { weight: 20, bytes: 9_000_000, measured: true }],
    ]);
  });

  it('plans fewer chunks by the sizes of the snapshot before, each up to the bytes, and a larger member alone', async () => {
    const resources = ['Beacon', 'Glow', 'Lamp', 'Taper', 'Wick'];
    const listed = await inventory([type('StaticResource')], { StaticResource: resources });
    const bytes = [40, 50, 120, 10, 30];
    const measured = resources.map((fullName, at) => ({
      type: 'StaticResource',
      fullName,
      listed: true,
      files: 1,
      bytes: bytes[at] ?? 0,
    }));
    const names = (chunks: readonly (readonly { fullName: string }[])[]): string[][] =>
      chunks.map((chunk) => chunk.map((member) => member.fullName));
    // Estimated, each static resource fills a chunk alone.
    expect(names(planChunks(listed, 20))).toEqual([['Beacon'], ['Glow'], ['Lamp'], ['Taper'], ['Wick']]);
    expect(names(planChunks(listed, 20, measured))).toEqual([resources]);
    expect(names(planChunks(listed, 20, measured, 100))).toEqual([['Beacon', 'Glow'], ['Lamp'], ['Taper', 'Wick']]);
    // The weight still counts: two files a chunk.
    expect(names(planChunks(listed, 2, measured, 100))).toEqual([['Beacon', 'Glow'], ['Lamp'], ['Taper', 'Wick']]);
    expect(names(planChunks(listed, 1, measured, 100))).toEqual([['Beacon'], ['Glow'], ['Lamp'], ['Taper'], ['Wick']]);
  });

  it('never puts two components that come back under the same name into one chunk', () => {
    const top = (name: string): Inventory['types'][number] => ({
      type: name,
      role: 'top',
      of: null,
      listing: 'ok',
      reason: null,
      code: null,
    });
    const of = (ofType: string, fullName: string, prefix: string | null = null): ListedComponent => ({
      ...item(ofType, fullName),
      namespacePrefix: prefix,
    });
    const listed: Inventory = {
      types: [top('AuraDefinitionBundle'), top('CustomObject')],
      notExcluded: [],
      items: [
        // One of the org's own and two of packages come back as Grid. Those of packages go first, and the org's own
        // last, so that it comes back alone in its turn.
        of('AuraDefinitionBundle', 'Grid'),
        of('AuraDefinitionBundle', 'Other'),
        // The org states no package for the first, so its name stays as it is.
        of('AuraDefinitionBundle', 'alpha__Config'),
        of('AuraDefinitionBundle', 'alpha__Grid', 'alpha'),
        of('AuraDefinitionBundle', 'beta__Config', 'beta'),
        of('AuraDefinitionBundle', 'beta__Grid', 'beta'),
        // A name is shared only within a type.
        of('CustomObject', 'Grid'),
        of('CustomObject', 'Thing__c'),
        of('CustomObject', 'gamma__Thing__c', 'gamma'),
      ],
      requests: 0,
    };
    const names = (plan: readonly (readonly { type: string; fullName: string }[])[]): string[][] =>
      plan.map((chunk) => chunk.map((member) => `${member.type} ${member.fullName}`));
    expect(names(planChunks(listed))).toEqual([
      [
        'AuraDefinitionBundle Other',
        'AuraDefinitionBundle alpha__Config',
        'AuraDefinitionBundle alpha__Grid',
        'AuraDefinitionBundle beta__Config',
        'CustomObject Grid',
        'CustomObject gamma__Thing__c',
      ],
      ['AuraDefinitionBundle beta__Grid', 'CustomObject Thing__c'],
      ['AuraDefinitionBundle Grid'],
    ]);
    // Each turn fills its chunks up to the weight, a bundle weighing 8 and an object 2, and none takes a member of
    // another.
    expect(names(planChunks(listed, 10)).map((chunk) => chunk.length)).toEqual([1, 1, 1, 2, 1, 2, 1]);
  });

  it('takes two names that differ only in case for one name, as Salesforce does', () => {
    const of = (fullName: string, prefix: string | null = null): ListedComponent => ({
      ...item('AuraDefinitionBundle', fullName),
      namespacePrefix: prefix,
    });
    const listed: Inventory = {
      types: [{ type: 'AuraDefinitionBundle', role: 'top', of: null, listing: 'ok', reason: null, code: null }],
      notExcluded: [],
      // The org's own Chip and two of packages that come back as chip and CHIP.
      items: [of('Chip'), of('Other'), of('alpha__chip', 'alpha'), of('beta__CHIP', 'beta')],
      requests: 0,
    };
    expect(planChunks(listed).map((chunk) => chunk.map((member) => member.fullName))).toEqual([
      ['Other', 'alpha__chip'],
      ['beta__CHIP'],
      ['Chip'],
    ]);
  });

  it("asks for the org's own components whose names differ only in case in one retrieve", () => {
    const of = (fullName: string, prefix: string | null = null): ListedComponent => ({
      ...item('ApexTestSuite', fullName),
      namespacePrefix: prefix,
    });
    const listed: Inventory = {
      types: [{ type: 'ApexTestSuite', role: 'top', of: null, listing: 'ok', reason: null, code: null }],
      notExcluded: [],
      // Two of the org's own whose names differ only in case: apart, both would come back, under two paths for one key
      // (decision record 0145). With a package's one, the two of the org's own share the turn after it.
      items: [of('Marble'), of('marble'), of('Other'), of('Quill'), of('QUILL'), of('alpha__quill', 'alpha')],
      requests: 0,
    };
    expect(planChunks(listed).map((chunk) => chunk.map((member) => member.fullName))).toEqual([
      ['Marble', 'Other', 'alpha__quill', 'marble'],
      ['QUILL', 'Quill'],
    ]);
  });

  it('never cuts a chunk between names that differ only in case', () => {
    const of = (type: string, fullName: string, prefix: string | null = null): ListedComponent => ({
      ...item(type, fullName),
      namespacePrefix: prefix,
    });
    const top = (type: string): Inventory['types'][number] => ({
      type,
      role: 'top',
      of: null,
      listing: 'ok',
      reason: null,
      code: null,
    });
    const listed: Inventory = {
      types: [top('ApexTestSuite'), top('QuickAction')],
      notExcluded: [],
      // By code unit, `Nib` and `Opal` stand between `Marble` and `marble`, and `Case.Lever` between an action and
      // its copy in a package, which keeps the name it comes back under (decision record 0142, point 2).
      items: [
        of('ApexTestSuite', 'Marble'),
        of('ApexTestSuite', 'marble'),
        of('ApexTestSuite', 'Nib'),
        of('ApexTestSuite', 'Opal'),
        of('QuickAction', 'Case.Knob'),
        of('QuickAction', 'Case.Lever'),
        of('QuickAction', 'alpha__case.knob', 'alpha'),
      ],
      requests: 0,
    };
    expect(planChunks(listed, 4).map((chunk) => chunk.map((member) => member.fullName))).toEqual([
      ['Marble', 'marble'],
      ['Nib', 'Opal'],
      ['Case.Knob', 'alpha__case.knob'],
      ['Case.Lever'],
    ]);
  });

  it('keeps the case where a component of a package is not held under its listed name', () => {
    const type = (name: string, role: 'top' | 'part', of: string | null = null): Inventory['types'][number] => ({
      type: name,
      role,
      of,
      listing: 'ok',
      reason: null,
      code: null,
    });
    const of = (ofType: string, fullName: string, prefix: string | null = null): ListedComponent => ({
      ...item(ofType, fullName),
      namespacePrefix: prefix,
    });
    const listed: Inventory = {
      types: [
        type('CustomObject', 'top'),
        type('CustomField', 'part', 'CustomObject'),
        type('Flow', 'top'),
        type('QuickAction', 'top'),
      ],
      notExcluded: [],
      items: [
        // An object has parts, a flow is never held, and a name with a dot keeps its name: their names differ only in
        // case, so they stay in one chunk.
        of('CustomObject', 'Pebble__c'),
        of('CustomObject', 'alpha__pebble__c', 'alpha'),
        of('Flow', 'Route'),
        of('Flow', 'alpha__route', 'alpha'),
        of('QuickAction', 'Case.Knob'),
        of('QuickAction', 'alpha__case.knob', 'alpha'),
        // Where the names are the same, they are retrieved apart, as before.
        of('Flow', 'Sprocket'),
        of('Flow', 'alpha__Sprocket', 'alpha'),
      ],
      requests: 0,
    };
    expect(planChunks(listed).map((chunk) => chunk.map((member) => `${member.type} ${member.fullName}`))).toEqual([
      [
        'CustomObject Pebble__c',
        'CustomObject alpha__pebble__c',
        'Flow Route',
        'Flow alpha__Sprocket',
        'Flow alpha__route',
        'QuickAction Case.Knob',
        'QuickAction alpha__case.knob',
      ],
      ['Flow Sprocket'],
    ]);
  });

  it('splits the members of a chunk in two halves', () => {
    const members = ['A', 'B', 'C'].map((fullName) => ({ type: 'ApexClass', fullName }));
    expect(splitMembers(members).map((half) => half.map((member) => member.fullName))).toEqual([['A', 'B'], ['C']]);
    expect(splitMembers(members.slice(0, 1))).toEqual([members.slice(0, 1), []]);
    expect(splitMembers([])).toEqual([[], []]);
  });

  it('keeps names that differ only in case in one half', () => {
    const halves = (...members: [string, string][]): string[][] =>
      splitMembers(members.map(([type, fullName]) => ({ type, fullName }))).map((half) =>
        half.map((member) => member.fullName),
      );
    expect(halves(['ApexTestSuite', 'Nib'], ['ApexTestSuite', 'Marble'], ['ApexTestSuite', 'marble'])).toEqual([
      ['Nib'],
      ['Marble', 'marble'],
    ]);
    expect(halves(['ApexTestSuite', 'Marble'], ['ApexTestSuite', 'Nib'], ['ApexTestSuite', 'marble'])).toEqual([
      ['Marble', 'marble'],
      ['Nib'],
    ]);
    expect(
      halves(['QuickAction', 'Case.Knob'], ['QuickAction', 'Case.Lever'], ['QuickAction', 'alpha__case.knob']),
    ).toEqual([['Case.Knob', 'alpha__case.knob'], ['Case.Lever']]);
    // Of another type, the same name is no reason to stay together; one group alone cannot be split.
    expect(halves(['ApexTestSuite', 'Marble'], ['ApexClass', 'marble'])).toEqual([['Marble'], ['marble']]);
    expect(halves(['ApexTestSuite', 'Marble'], ['ApexTestSuite', 'marble'])).toEqual([['Marble', 'marble'], []]);
  });

  it('names the types of parts that are stored in files of their own, with the type of their parent', async () => {
    const parentOf = await partsWithOwnFiles();
    expect(parentOf.get('CustomField')).toBe('CustomObject');
    expect(parentOf.get('RecordType')).toBe('CustomObject');
    expect(parentOf.get('ValidationRule')).toBe('CustomObject');
    // The rules of a workflow and the labels stay in the one file of their parent.
    expect(parentOf.has('WorkflowRule')).toBe(false);
    expect(parentOf.has('CustomLabel')).toBe(false);
    expect(parentOf.has('CustomObject')).toBe(false);
    expect(parentOf.has('ApexClass')).toBe(false);
  });
});

describe('the inventory of the mock org', () => {
  const ORG_ID = '00Dxx0000000001EAA';
  const source: OrgSource = {
    name: 'prod',
    kind: 'org',
    description: null,
    orgId: ORG_ID,
    loginUrl: null,
    excludeTypes: [],
  };
  let mock: MockOrg;

  beforeAll(async () => {
    mock = await startMockOrg({ versions: ['66.0'] });
    mock.metadata = await metadataFromSource(FIXTURE);
  });
  afterAll(async () => {
    await mock.close();
    await forgetCliLogins();
  });

  it('holds the components of the fixture project, and plans to retrieve each object with its parts', async () => {
    await seedCliLogin({
      username: 'dev@example.com',
      orgId: ORG_ID,
      instanceUrl: mock.url,
      accessToken: 'the-session',
    });
    mock.sessions.add('the-session');
    mock.metadata?.unlistedParents.add('CustomObject:Account');
    const session = await connectToOrg(source, undefined, {});
    const inventory = await takeInventory(await metadataApi(session.connection, session.apiVersion));
    expect(inventory.types.filter((one) => one.listing !== 'ok')).toEqual([]);
    expect(inventory.types.filter((one) => one.role === 'top').map((one) => one.type)).toEqual([
      'ApexClass',
      'ApexComponent',
      'ApexPage',
      'ApexTrigger',
      'AuraDefinitionBundle',
      'CustomApplication',
      'CustomLabels',
      'CustomMetadata',
      'CustomObject',
      'CustomPermission',
      'CustomTab',
      'EmailTemplate',
      'ExternalCredential',
      'FlexiPage',
      'Flow',
      // The mock org keeps a definition of every flow, as an org does.
      'FlowDefinition',
      'GlobalValueSet',
      'Layout',
      'LightningComponentBundle',
      'MutingPermissionSet',
      'NamedCredential',
      'PermissionSet',
      'PermissionSetGroup',
      'Profile',
      'QuickAction',
      'ReportType',
      'Workflow',
    ]);
    const counts = new Map<string, number>();
    for (const one of inventory.items) counts.set(one.type, (counts.get(one.type) ?? 0) + 1);
    // The org lists the six objects of the project and the user, of which the project has only fields. The
    // account, of which it has only parts too, is the parent this org does not list.
    expect(Object.fromEntries(counts)).toMatchObject({
      ApexComponent: 1,
      ApexPage: 2,
      ApexTrigger: 3,
      AuraDefinitionBundle: 2,
      CustomApplication: 1,
      CustomLabel: 1,
      CustomLabels: 1,
      CustomMetadata: 7,
      CustomObject: 7,
      CustomPermission: 1,
      CustomTab: 1,
      EmailTemplate: 2,
      ExternalCredential: 1,
      Flow: 10,
      FlowDefinition: 10,
      GlobalValueSet: 1,
      LightningComponentBundle: 2,
      MutingPermissionSet: 1,
      NamedCredential: 1,
      PermissionSet: 2,
      PermissionSetGroup: 1,
      Profile: 1,
      QuickAction: 1,
      ReportType: 1,
      Workflow: 2,
    });
    expect(counts.get('CustomField')).toBeGreaterThan(10);
    const objects = planChunks(inventory)
      .flat()
      .filter((member) => member.type === 'CustomObject')
      .map((member) => member.fullName);
    expect(objects).toEqual([
      'Account',
      'Billing_Rule__mdt',
      'Billing_Settings__c',
      'Invoice_Line__c',
      'Invoice_Paid__e',
      'Invoice__c',
      'Tax_Code__c',
      'User',
    ]);
  });
});

describe('the types a chunk can change (decision record 0154)', () => {
  it('are the translations the record names, each a type of the Salesforce library', () => {
    expect([...RETRIEVE_DEPENDENT_TYPES].sort()).toEqual([
      'CustomFieldTranslation',
      'CustomObjectTranslation',
      'GlobalValueSetTranslation',
      'StandardValueSetTranslation',
      'Translations',
    ]);
    const registry = new RegistryAccess();
    for (const name of RETRIEVE_DEPENDENT_TYPES) expect(registry.getTypeByName(name).name).toBe(name);
    // Of them, the translation of a field is the one the library keeps as a part of another, which the org does not
    // list.
    expect([...RETRIEVE_DEPENDENT_PARTS]).toEqual(['CustomFieldTranslation']);
    const parts = [...RETRIEVE_DEPENDENT_TYPES].filter((name) => {
      const type = registry.getTypeByName(name);
      return registry.getParentType(type.id) !== undefined && type.isAddressable === false;
    });
    expect(parts).toEqual([...RETRIEVE_DEPENDENT_PARTS]);
  });

  it('are the types the schema of the output of the command line allows in retrieveDependent', () => {
    const schema = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../cli/schemas/output.schema.json'), 'utf8'),
    ) as {
      $defs: {
        compare: { properties: { retrieveDependent: { items: { properties: { type: { enum: string[] } } } } } };
      };
    };
    expect(schema.$defs.compare.properties.retrieveDependent.items.properties.type.enum).toEqual(
      [...RETRIEVE_DEPENDENT_TYPES].sort(),
    );
  });
});
