/**
 * `access`: who is given access to a component in a snapshot, and the Apex that reads or writes an object or a field
 * (decision record 0131), asked through the workspace.
 *
 * The answers for the fixture project are golden files, which a person reviews. The cases the fixture does not hold,
 * such as a user permission that gives access without a grant and a muting permission set that takes all of a grant
 * away, are written into a copy of it here.
 */
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AccessReport } from '../src/api/access.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { addInventory } from '../src/store/journal.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addIssue } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const DEFAULT = 'project/force-app/main/default';

interface Failure {
  code: string;
  message: string;
  hint?: string;
  details?: Record<string, unknown>;
}

async function failure(run: () => Promise<unknown>): Promise<Failure> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => Failure }).toJSON();
  }
  throw new Error('did not throw');
}

/** A report without the moment its snapshot was taken and the version of the engine that analysed it. */
const timeless = (report: AccessReport): unknown => ({
  ...report,
  snapshot: { ...report.snapshot, finishedAt: 'TIME', analysedBy: 'VERSION' },
});

/** The questions whose answers are golden files: one of each type an answer can be asked of. */
const GOLDEN: readonly (readonly [string, string, string])[] = [
  ['a field that profiles, sets and code read', 'Invoice__c.Amount__c', 'amount'],
  // The name alone means the object, and the answer names the tab and the file of workflow rules of the name.
  ['an object, of which a muting permission set takes something away', 'Invoice__c', 'object'],
  ['a field that only View All Fields of its object gives', 'Tax_Code__c.Rate__c', 'rate'],
  ['a class', 'InvoiceController', 'class'],
  ['a page', 'InvoiceDetail', 'page'],
  ['a custom permission', 'Approve_Large_Invoices', 'custom-permission'],
  ['a flow', 'Invoice_Review_Screen', 'flow'],
  ['a record type', 'Invoice__c.Credit_Note', 'record-type'],
  // The name alone also fits a folder of email templates.
  ['an application', 'CustomApplication:Billing', 'application'],
  ['a tab', 'CustomTab:Invoice__c', 'tab'],
];

/** Writes `text` before the closing tag of the file of the fixture at `path`. */
const insert = (root: string, path: string, closing: string, text: string): void => {
  const file = join(root, DEFAULT, path);
  const content = readFileSync(file, 'utf8');
  expect(content).toContain(closing);
  writeFileSync(file, content.replace(closing, `${text}${closing}`));
};

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'an access question with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };
    let database = '';

    /** Changes the database of the workspace of the last `setUp`, in one transaction. */
    function inStore(work: (store: Store) => void): void {
      const store = openStore({ path: database, driver });
      try {
        store.write(() => {
          work(store);
        });
      } finally {
        store.close();
      }
    }

    /** A workspace with a copy of the fixture project as the source `fixture`, changed by `change`, and a snapshot. */
    async function setUp(change: (root: string) => void = () => undefined): Promise<Workspace> {
      const root = temp.next();
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n',
      );
      change(root);
      database = join(root, '.orglens', 'orglens.db');
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('fixture');
      return workspace;
    }

    it.each(GOLDEN)('answers for %s as its golden file says', async (_what, component, file) => {
      const workspace = await setUp();
      const report = await workspace.access('fixture', component);
      await expect(`${JSON.stringify(timeless(report), null, 2)}\n`).toMatchFileSnapshot(
        `./golden/access/${file}.json`,
      );
    });

    it('names the sharing, the version of the API and how each statement runs of the code that reads a field', async () => {
      const workspace = await setUp();
      const { code } = await workspace.access('fixture', 'Invoice__c.Amount__c');
      const shown = code.map(
        (one) =>
          `${one.from} ${String(one.sharing)} ${String(one.apiVersion)} ${one.kind} ${String(one.via)} ${String(one.runs)} ${String(one.how)}`,
      );
      // A query WITH SECURITY_ENFORCED, a query WITH SYSTEM_MODE of a class without sharing, and a text a method runs
      // with AccessLevel.USER_MODE (decision record 0130).
      expect(shown).toContain('ApexClass:invoiceaccess#method:enforced() with 65.0 reads soql user security-enforced');
      expect(shown).toContain(
        'ApexClass:invoicearchive#method:archive(set<id>) without 65.0 reads soql system system-mode',
      );
      expect(shown).toContain(
        'ApexClass:invoiceselector#method:aboveamount(decimal) inherited 65.0 reads text user access-level',
      );
      // A test class declares no keyword, and is marked as a test.
      expect(code.filter((one) => one.test).map((one) => `${one.from} ${String(one.sharing)}`)).toEqual([
        'ApexClass:invoicepricingtest#method:invoicewithlines() none',
        'ApexClass:invoiceservicetest#method:setup() none',
      ]);
      // Every member of the code is of a class or a trigger of the snapshot, with the version its file is saved at.
      expect(code.every((one) => one.apiVersion === '65.0')).toBe(true);
    });

    it('names a trigger that reads a field with no class and no keyword of sharing', async () => {
      const workspace = await setUp((root) => {
        writeFileSync(
          join(root, DEFAULT, 'triggers/InvoiceAudit.trigger'),
          [
            'trigger InvoiceAudit on Invoice__c (before insert) {',
            '    for (Invoice__c row : Trigger.new) {',
            '        Decimal amount = row.Amount__c;',
            '    }',
            '}',
            '',
          ].join('\n'),
        );
        writeFileSync(
          join(root, DEFAULT, 'triggers/InvoiceAudit.trigger-meta.xml'),
          [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<ApexTrigger xmlns="http://soap.sforce.com/2006/04/metadata">',
            '    <apiVersion>64.0</apiVersion>',
            '    <status>Active</status>',
            '</ApexTrigger>',
            '',
          ].join('\n'),
        );
      });
      const { code } = await workspace.access('fixture', 'Invoice__c.Amount__c');
      expect(code.filter((one) => one.from.startsWith('ApexTrigger:'))).toEqual([
        {
          from: 'ApexTrigger:invoiceaudit',
          name: 'InvoiceAudit',
          class: null,
          sharing: null,
          apiVersion: '64.0',
          test: false,
          kind: 'reads',
          via: 'field',
          op: null,
          confidence: 'confirmed',
          runs: null,
          how: null,
          mark: null,
          file: 'force-app/main/default/triggers/InvoiceAudit.trigger',
          line: 3,
          column: 30,
        },
      ]);
    });

    it('answers nothing of the code and of what gives access without a grant for a component other than data', async () => {
      const workspace = await setUp();
      const report = await workspace.access('fixture', 'InvoiceController');
      expect(report.withoutGrantLookedFor).toEqual({ user: [], ofObject: [] });
      expect(report.withoutGrant).toEqual([]);
      expect(report.code).toEqual([]);
      expect(report.complete).toBe(true);
      expect(report.mayMiss).toBe(false);
    });

    it.each([
      [
        'a method of a class',
        'InvoiceController.pay',
        'Access is given to a whole class, not to ApexClass:invoicecontroller#method:pay(id).',
        'Ask about ApexClass:invoicecontroller.',
      ],
      [
        'an element of a flow',
        'Invoice_Recalculate.Set_Amount',
        'Access is given to a whole flow, not to Flow:invoice_recalculate#element:set_amount.',
        'Ask about Flow:invoice_recalculate.',
      ],
      [
        'an inner class',
        'InvoiceArchive.Entry',
        'Access is given to a whole class, not to ApexClass:invoicearchive#inner:entry.',
        'Ask about ApexClass:invoicearchive.',
      ],
      [
        'a trigger',
        'InvoiceTrigger',
        'No profile or permission set grants a component of the type ApexTrigger, such as ApexTrigger:invoicetrigger.',
        'Ask about an object, a field, a record type, a class, a page, a custom permission, a flow, a tab or an application.',
      ],
      [
        'a validation rule',
        'Invoice__c.Locked_When_Paid',
        'No profile or permission set grants a component of the type ValidationRule, such as ValidationRule:invoice__c.locked_when_paid.',
        'Ask about an object, a field, a record type, a class, a page, a custom permission, a flow, a tab or an application.',
      ],
    ])('refuses %s, which no profile or permission set grants', async (_what, component, message, hint) => {
      const workspace = await setUp();
      const failed = await failure(() => workspace.access('fixture', component));
      expect(failed).toMatchObject({ code: 'ACCESS_NOT_GRANTED', message, hint });
    });

    it('names a profile and a permission set with a user permission that gives access to every object, and what a group mutes of it', async () => {
      const workspace = await setUp((root) => {
        insert(
          root,
          'profiles/Billing_Clerk.profile-meta.xml',
          '</Profile>',
          '    <userPermissions>\n        <enabled>true</enabled>\n        <name>ViewAllData</name>\n    </userPermissions>\n',
        );
        writeFileSync(
          join(root, DEFAULT, 'permissionsets/Data_Admin.permissionset-meta.xml'),
          [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<PermissionSet xmlns="http://soap.sforce.com/2006/04/metadata">',
            '    <hasActivationRequired>false</hasActivationRequired>',
            '    <label>Data Admin</label>',
            '    <userPermissions>',
            '        <enabled>true</enabled>',
            '        <name>ModifyAllData</name>',
            '    </userPermissions>',
            '    <userPermissions>',
            '        <enabled>true</enabled>',
            '        <name>ViewAllData</name>',
            '    </userPermissions>',
            '</PermissionSet>',
            '',
          ].join('\n'),
        );
        insert(
          root,
          'permissionsetgroups/Billing_Team.permissionsetgroup-meta.xml',
          '    <permissionSets>Invoice_Manager</permissionSets>',
          '    <permissionSets>Data_Admin</permissionSets>\n',
        );
        insert(
          root,
          'mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml',
          '</MutingPermissionSet>',
          '    <userPermissions>\n        <enabled>true</enabled>\n        <name>ModifyAllData</name>\n    </userPermissions>\n',
        );
      });
      for (const component of ['Invoice__c', 'Invoice__c.Amount__c']) {
        const report = await workspace.access('fixture', component);
        expect(report.withoutGrantLookedFor.user).toEqual(['ViewAllData', 'ModifyAllData']);
        expect(
          report.withoutGrant.map((one) => ({
            key: one.key,
            userPermissions: one.userPermissions,
            ofObject: one.ofObject,
            groups: one.groups,
          })),
        ).toEqual([
          { key: 'Profile:billing_clerk', userPermissions: ['ViewAllData'], ofObject: [], groups: [] },
          {
            key: 'PermissionSet:data_admin',
            userPermissions: ['ViewAllData', 'ModifyAllData'],
            ofObject: [],
            groups: [
              {
                group: 'PermissionSetGroup:billing_team',
                name: 'Billing_Team',
                mutedBy: [{ key: 'MutingPermissionSet:invoice_no_create', name: 'Invoice_No_Create' }],
                takesAway: ['ModifyAllData'],
                nothingLeft: false,
              },
            ],
          },
        ]);
      }
      // A class is given by its own grant only.
      expect((await workspace.access('fixture', 'InvoiceController')).withoutGrant).toEqual([]);
    });

    /** Two holders of the user permission RunFlow: a profile, and a permission set of the group Billing_Team. */
    const withRunFlow = (root: string): void => {
      const runFlow =
        '    <userPermissions>\n        <enabled>true</enabled>\n        <name>RunFlow</name>\n    </userPermissions>\n';
      insert(root, 'profiles/Billing_Clerk.profile-meta.xml', '</Profile>', runFlow);
      insert(root, 'permissionsets/Invoice_Viewer.permissionset-meta.xml', '</PermissionSet>', runFlow);
      insert(
        root,
        'mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml',
        '</MutingPermissionSet>',
        runFlow,
      );
    };
    const REVIEW = 'flows/Invoice_Review_Screen.flow-meta.xml';

    it('names who holds the user permission RunFlow for a flow that does not restrict who runs it', async () => {
      const workspace = await setUp(withRunFlow);
      const report = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(report).toMatchObject({ restricted: false, complete: true });
      expect(report.grants.map((one) => one.key)).toEqual(['PermissionSet:invoice_manager']);
      expect(report.withoutGrantLookedFor).toEqual({ user: ['RunFlow'], ofObject: [] });
      expect(report.withoutGrant.map((one) => [one.key, one.userPermissions, one.groups])).toEqual([
        ['Profile:billing_clerk', ['RunFlow'], []],
        [
          'PermissionSet:invoice_viewer',
          ['RunFlow'],
          [
            {
              group: 'PermissionSetGroup:billing_team',
              name: 'Billing_Team',
              mutedBy: [{ key: 'MutingPermissionSet:invoice_no_create', name: 'Invoice_No_Create' }],
              takesAway: ['RunFlow'],
              nothingLeft: true,
            },
          ],
        ],
      ]);
      // The permission is of flows alone, and only a flow says whether it is restricted.
      const ofClass = await workspace.access('fixture', 'InvoiceController');
      expect(ofClass).toMatchObject({ restricted: null, withoutGrant: [] });
      const ofObject = await workspace.access('fixture', 'Invoice__c');
      expect(ofObject).toMatchObject({ restricted: null, withoutGrant: [] });
    });

    it('names the grants alone for a flow that restricts who runs it', async () => {
      const workspace = await setUp((root) => {
        withRunFlow(root);
        insert(
          root,
          REVIEW,
          '    <label>Invoice Review Screen</label>',
          '    <isAdditionalPermissionRequiredToRun>true</isAdditionalPermissionRequiredToRun>\n',
        );
      });
      const report = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(report.restricted).toBe(true);
      expect(report.grants.map((one) => one.key)).toEqual(['PermissionSet:invoice_manager']);
      expect(report.withoutGrantLookedFor).toEqual({ user: [], ofObject: [] });
      expect(report.withoutGrant).toEqual([]);
    });

    it('says that it does not know whether a flow is restricted where its file does not tell', async () => {
      const workspace = await setUp((root) => {
        withRunFlow(root);
        // What Salesforce hands out of a flow of a package that does not show its content: settings, and no status.
        writeFileSync(
          join(root, DEFAULT, REVIEW),
          [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<Flow xmlns="http://soap.sforce.com/2006/04/metadata">',
            '    <apiVersion>65.0</apiVersion>',
            '    <label>Invoice Review Screen</label>',
            '</Flow>',
            '',
          ].join('\n'),
        );
        // A file that ends inside a tag.
        writeFileSync(join(root, DEFAULT, 'flows/Invoice_Recalculate.flow-meta.xml'), '<Flow><label>Invoice');
      });
      for (const flow of ['Invoice_Review_Screen', 'Flow:Invoice_Recalculate']) {
        const report = await workspace.access('fixture', flow);
        expect(report.restricted).toBe(null);
        expect(report.withoutGrantLookedFor.user).toEqual(['RunFlow']);
        expect(report.withoutGrant.map((one) => one.key)).toEqual([
          'Profile:billing_clerk',
          'PermissionSet:invoice_viewer',
        ]);
      }
    });

    it('says where the muting permission sets of a group take all of a grant away', async () => {
      const workspace = await setUp((root) => {
        insert(
          root,
          'mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml',
          '    <objectPermissions>',
          '    <classAccesses>\n        <apexClass>InvoiceController</apexClass>\n        <enabled>true</enabled>\n    </classAccesses>\n',
        );
        insert(
          root,
          'mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml',
          '</MutingPermissionSet>',
          [
            '    <objectPermissions>',
            '        <allowCreate>false</allowCreate>',
            '        <allowDelete>false</allowDelete>',
            '        <allowEdit>false</allowEdit>',
            '        <allowRead>false</allowRead>',
            '        <modifyAllRecords>false</modifyAllRecords>',
            '        <object>Tax_Code__c</object>',
            '        <viewAllFields>true</viewAllFields>',
            '        <viewAllRecords>false</viewAllRecords>',
            '    </objectPermissions>',
            '',
          ].join('\n'),
        );
      });
      const ofClass = await workspace.access('fixture', 'InvoiceController');
      expect(ofClass.grants.map((grant) => [grant.key, grant.groups])).toEqual([
        ['Profile:billing_clerk', []],
        [
          'PermissionSet:invoice_manager',
          [
            {
              group: 'PermissionSetGroup:billing_team',
              name: 'Billing_Team',
              mutedBy: [{ key: 'MutingPermissionSet:invoice_no_create', name: 'Invoice_No_Create' }],
              takesAway: [],
              nothingLeft: true,
            },
          ],
        ],
      ]);
      expect(ofClass.muted.map((one) => [one.key, one.access, one.groups])).toEqual([
        [
          'MutingPermissionSet:invoice_no_create',
          null,
          [{ key: 'PermissionSetGroup:billing_team', name: 'Billing_Team' }],
        ],
      ]);
      // What a grant of the object of a field gives to every field of it, muted in the group.
      const ofField = await workspace.access('fixture', 'Tax_Code__c.Rate__c');
      expect(ofField.withoutGrant.map((one) => [one.key, one.ofObject, one.groups])).toEqual([
        [
          'PermissionSet:invoice_viewer',
          ['view-all-fields'],
          [
            {
              group: 'PermissionSetGroup:billing_team',
              name: 'Billing_Team',
              mutedBy: [{ key: 'MutingPermissionSet:invoice_no_create', name: 'Invoice_No_Create' }],
              takesAway: ['view-all-fields'],
              nothingLeft: true,
            },
          ],
        ],
      ]);
    });

    it('lists a grant of a set of a managed package with its package', async () => {
      const workspace = await setUp();
      // What an org lists of a permission set and a muting permission set of an installed package (decision record 0076).
      inStore((store) => {
        addInventory(
          store,
          1,
          [
            { type: 'PermissionSet', fullName: 'Invoice_Viewer' },
            { type: 'MutingPermissionSet', fullName: 'Invoice_No_Create' },
          ].map((item) => ({
            ...item,
            salesforceId: null,
            lastModifiedAt: null,
            namespacePrefix: 'acme',
            manageableState: 'installed',
          })),
        );
      });
      const field = await workspace.access('fixture', 'Invoice__c.Amount__c');
      expect(field.grants.map((grant) => [grant.key, grant.package])).toEqual([
        ['Profile:billing_clerk', null],
        ['PermissionSet:invoice_manager', null],
        ['PermissionSet:invoice_viewer', 'acme'],
      ]);
      const object = await workspace.access('fixture', 'Invoice__c');
      expect(object.muted.map((one) => [one.key, one.package])).toEqual([
        ['MutingPermissionSet:invoice_no_create', 'acme'],
      ]);
    });

    it('makes the permission sets partial where the org listed one of a managed package and did not hand it out', async () => {
      const workspace = await setUp();
      const before = await workspace.access('fixture', 'Invoice__c.Amount__c');
      expect([before.notCovered.partial, before.mayMiss]).toEqual([[], false]);
      // A set the org listed as of an installed package, which no reference names and which did not come back. The
      // answer keeps the sets of packages, so it can be one that grants the field (decision record 0076).
      inStore((store) => {
        addInventory(store, 1, [
          {
            type: 'PermissionSet',
            fullName: 'acme__Hidden',
            salesforceId: null,
            lastModifiedAt: null,
            namespacePrefix: 'acme',
            manageableState: 'installed',
          },
        ]);
        store.run(
          "UPDATE snapshot_type_coverage SET listed = listed + 1 WHERE snapshot_id = 1 AND type = 'PermissionSet'",
        );
      });
      const after = await workspace.access('fixture', 'Invoice__c.Amount__c');
      expect(after.notCovered.partial.map((gap) => gap.type)).toEqual(['PermissionSet']);
      expect(after.mayMiss).toBe(true);
    });

    it('counts an error of the analysis only where it is of a type the answer reads, or of no component', async () => {
      const workspace = await setUp();
      const errors = async (component: string): Promise<[number, boolean]> => {
        const report = await workspace.access('fixture', component);
        return [report.notCovered.analysisErrors, report.mayMiss];
      };
      const asked = ['InvoiceController', 'Invoice__c.Amount__c'];
      const error = (componentKey: string | null): void => {
        inStore((store) => {
          store.run(
            `INSERT INTO snapshot_issue (snapshot_id, severity, code, component_key, message, details, stage)
             VALUES (1, 'error', 'METADATA_UNEXPECTED', ?, 'm', NULL, 'analysis')`,
            componentKey,
          );
        });
      };
      expect(await Promise.all(asked.map(errors))).toEqual([
        [0, false],
        [0, false],
      ]);
      // A flow is read by no answer about access.
      error('Flow:invoice_after_save');
      expect(await Promise.all(asked.map(errors))).toEqual([
        [0, false],
        [0, false],
      ]);
      // A class is read by the answer about a field, for its code, and not by the answer about a class.
      error('ApexClass:invoiceservice');
      expect(await Promise.all(asked.map(errors))).toEqual([
        [0, false],
        [1, true],
      ]);
      // A profile is read by every answer, and so is an error of no component.
      error('Profile:billing_clerk');
      error(null);
      expect(await Promise.all(asked.map(errors))).toEqual([
        [2, true],
        [3, true],
      ]);
    });

    it('counts a warning about the access of profiles to a flow only where it names the flow asked about', async () => {
      const workspace = await setUp();
      const warnings = async (component: string): Promise<[number, boolean]> => {
        const report = await workspace.access('fixture', component);
        return [report.notCovered.analysisWarnings, report.complete];
      };
      const asked = ['Invoice_Review_Screen', 'Invoice_After_Save', 'Invoice__c.Amount__c'];
      expect(await Promise.all(asked.map(warnings))).toEqual([
        [0, true],
        [0, true],
        [4, false],
      ]);
      // Profiles that came back without the definition of a flow (decision record 0129).
      inStore((store) => {
        addIssue(store, 1, {
          severity: 'warning',
          code: 'FLOW_ACCESS_UNKNOWN',
          message: 'm',
          componentKey: null,
          details: { types: ['Profile'], flows: ['Invoice_Review_Screen'], flowCount: 1 },
        });
      });
      expect(await Promise.all(asked.map(warnings))).toEqual([
        [1, false],
        [0, true],
        [4, false],
      ]);
      // Profiles and permission sets that hold only the access of their chunk (decision record 0125) bear on any answer.
      inStore((store) => {
        addIssue(store, 1, {
          severity: 'warning',
          code: 'ACCESS_INCOMPLETE',
          message: 'm',
          componentKey: null,
          details: { types: ['PermissionSet', 'Profile'] },
        });
      });
      expect(await Promise.all(asked.map(warnings))).toEqual([
        [2, false],
        [1, false],
        [5, false],
      ]);
    });
  },
);
