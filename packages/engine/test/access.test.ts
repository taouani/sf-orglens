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

    const userPermission = (name: string, enabled = true): string =>
      `    <userPermissions>\n        <enabled>${String(enabled)}</enabled>\n        <name>${name}</name>\n    </userPermissions>\n`;
    /** Two holders of the user permission RunFlow: a profile, and a permission set of the group Billing_Team. */
    const withRunFlow = (root: string): void => {
      const runFlow = userPermission('RunFlow');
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
      expect(report.flow).toEqual({ restricted: false, status: 'Active', trigger: null });
      expect(report.complete).toBe(true);
      expect(report.grants.map((one) => one.key)).toEqual(['PermissionSet:invoice_manager']);
      expect(report.withoutGrantLookedFor).toEqual({ user: ['RunFlow', 'ManageInteraction'], ofObject: [] });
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
      // The permission is of flows alone.
      expect(await workspace.access('fixture', 'InvoiceController')).toMatchObject({ flow: null, withoutGrant: [] });
      expect(await workspace.access('fixture', 'Invoice__c')).toMatchObject({ flow: null, withoutGrant: [] });
    });

    it('names who holds the user permission ManageInteraction for such a flow, with what is left of the two in a group', async () => {
      const workspace = await setUp((root) => {
        withRunFlow(root);
        const manage = userPermission('ManageInteraction');
        // The set holds both, and its group mutes RunFlow alone. The profile turns the second off.
        insert(root, 'permissionsets/Invoice_Viewer.permissionset-meta.xml', '</PermissionSet>', manage);
        insert(root, 'permissionsets/Invoice_Manager.permissionset-meta.xml', '</PermissionSet>', manage);
        const off = userPermission('ManageInteraction', false);
        insert(root, 'profiles/Billing_Clerk.profile-meta.xml', '</Profile>', off);
      });
      const report = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(
        report.withoutGrant.map((one) => [
          one.key,
          one.userPermissions,
          one.groups.map((group) => [group.takesAway, group.nothingLeft]),
        ]),
      ).toEqual([
        ['Profile:billing_clerk', ['RunFlow'], []],
        ['PermissionSet:invoice_manager', ['ManageInteraction'], [[[], false]]],
        ['PermissionSet:invoice_viewer', ['RunFlow', 'ManageInteraction'], [[['RunFlow'], false]]],
      ]);
    });

    /** Changes the project so that the flow of the review says `value` of whether it restricts who runs it. */
    const flagged = (value: string) => (root: string) => {
      withRunFlow(root);
      insert(
        root,
        REVIEW,
        '    <label>Invoice Review Screen</label>',
        `    <isAdditionalPermissionRequiredToRun>${value}</isAdditionalPermissionRequiredToRun>\n`,
      );
    };

    it.each(['true', '1'])('names the grants alone for a flow that restricts who runs it (%s)', async (value) => {
      const workspace = await setUp(flagged(value));
      const report = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(report).toMatchObject({ flow: { restricted: true, trigger: null }, complete: true, withoutGrant: [] });
      expect(report.grants.map((one) => one.key)).toEqual(['PermissionSet:invoice_manager']);
      expect(report.withoutGrantLookedFor).toEqual({ user: [], ofObject: [] });
    });

    it.each([
      ['false', false],
      ['0', false],
      // What no flow of Salesforce says: it is not taken for either.
      ['maybe', null],
      ['', null],
    ] as const)('reads the flag "%s" of a flow as %s', async (value, restricted) => {
      const workspace = await setUp(flagged(value));
      const report = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(report.flow?.restricted).toBe(restricted);
      expect(report.complete).toBe(restricted !== null);
      expect(report.withoutGrant.map((one) => one.key)).toEqual([
        'Profile:billing_clerk',
        'PermissionSet:invoice_viewer',
      ]);
    });

    it('gives the status of a flow that is not active', async () => {
      const workspace = await setUp((root) => {
        const file = join(root, DEFAULT, REVIEW);
        writeFileSync(file, readFileSync(file, 'utf8').replace('<status>Active<', '<status>Draft<'));
      });
      const { flow } = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(flow).toEqual({ restricted: false, status: 'Draft', trigger: null });
    });

    const flowFile = (...lines: readonly string[]): string =>
      ['<?xml version="1.0" encoding="UTF-8"?>', '<Flow xmlns="http://soap.sforce.com/2006/04/metadata">']
        .concat(lines, '</Flow>', '')
        .join('\n');

    it.each([
      ['a flow that a change of a record starts', 'Invoice_After_Save', null, 'RecordAfterSave'],
      [
        'a process of Process Builder',
        'Started',
        flowFile('<processType>Workflow</processType>', '<status>Active</status>'),
        'Workflow',
      ],
      // A trigger wins over the type of the process, and where the file does not tell of a restriction, it need not.
      [
        'a flow of a package that shows its start',
        'Started',
        flowFile('<start><triggerType>Scheduled</triggerType></start>', '<processType>Workflow</processType>'),
        'Scheduled',
      ],
      // Settings alone, of which one says what starts it: whether it is restricted is not known, and need not be.
      ['a process that an event starts', 'Started', flowFile('<processType>CustomEvent</processType>'), 'CustomEvent'],
    ])('looks for no user permission for %s', async (_what, name, content, trigger) => {
      const workspace = await setUp((root) => {
        withRunFlow(root);
        if (content !== null) writeFileSync(join(root, DEFAULT, `flows/${name}.flow-meta.xml`), content);
      });
      const report = await workspace.access('fixture', `Flow:${name}`);
      expect(report.flow?.trigger).toBe(trigger);
      expect(report.withoutGrantLookedFor).toEqual({ user: [], ofObject: [] });
      expect(report.withoutGrant).toEqual([]);
      expect(report.complete).toBe(true);
    });

    it('takes a trigger of the type None for none', async () => {
      const workspace = await setUp((root) => {
        const start = '<start><triggerType>None</triggerType></start>';
        writeFileSync(join(root, DEFAULT, 'flows/Started.flow-meta.xml'), flowFile(start, '<status>Active</status>'));
      });
      const { flow } = await workspace.access('fixture', 'Flow:Started');
      expect(flow).toEqual({ restricted: false, status: 'Active', trigger: null });
    });

    it.each([
      // What Salesforce hands out of a flow of a package that does not show its content: settings, and no status.
      ['holds only settings', flowFile('<apiVersion>65.0</apiVersion>', '<label>Untold</label>'), null],
      [
        'holds only settings, and the restriction is one of them',
        flowFile('<isAdditionalPermissionRequiredToRun>true</isAdditionalPermissionRequiredToRun>'),
        true,
      ],
      ['ends inside a tag', '<Flow><label>Untold', null],
      ['is of another type', '<Foo><status>Active</status></Foo>', null],
    ])('says what is known of a flow whose file %s', async (_what, content, restricted) => {
      const workspace = await setUp((root) => {
        withRunFlow(root);
        writeFileSync(join(root, DEFAULT, 'flows/Untold.flow-meta.xml'), content);
      });
      const report = await workspace.access('fixture', 'Flow:Untold');
      expect(report.flow).toEqual({ restricted, status: null, trigger: null });
      expect(report.withoutGrantLookedFor.user).toEqual(restricted === true ? [] : ['RunFlow', 'ManageInteraction']);
      expect(report.withoutGrant).toHaveLength(restricted === true ? 0 : 2);
      if (restricted === null) expect(report.complete).toBe(false);
    });

    it('does not know who runs a flow of which the snapshot holds no file, or a version that may not be the active one', async () => {
      const workspace = await setUp((root) => {
        const access =
          '    <flowAccesses>\n        <enabled>true</enabled>\n        <flow>kiln__Elsewhere</flow>\n    </flowAccesses>\n';
        insert(root, 'permissionsets/Invoice_Viewer.permissionset-meta.xml', '</PermissionSet>', access);
      });
      const untold = { restricted: null, status: null, trigger: null };
      const ofNoFile = await workspace.access('fixture', 'Flow:kiln__Elsewhere');
      expect(ofNoFile).toMatchObject({ flow: untold, complete: false, mayMiss: false });
      expect(ofNoFile.grants.map((one) => one.key)).toEqual(['PermissionSet:invoice_viewer']);

      // What a snapshot of an org writes where it could not tell which version is active (decision record 0062).
      inStore((store) => {
        addIssue(store, 1, {
          severity: 'warning',
          code: 'FLOW_VERSION_UNKNOWN',
          message: 'It is not known.',
          componentKey: 'Flow:invoice_review_screen',
          details: { types: ['Flow'] },
        });
      });
      const ofAnother = await workspace.access('fixture', 'Invoice_Review_Screen');
      expect(ofAnother).toMatchObject({ flow: untold, complete: false });
      const ofTheOther = await workspace.access('fixture', 'Invoice_Recalculate');
      expect(ofTheOther).toMatchObject({ flow: { restricted: false }, complete: true });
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
