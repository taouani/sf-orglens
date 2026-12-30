import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { afterAll, describe, expect, it } from 'vitest';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { foldersUnderName, pathUnderName, unpackRetrieve } from '../src/sources/retrieved.ts';
import { metadataFromSource } from './helpers/mock-metadata.ts';
import { tempDirs } from './helpers/store.ts';

const FIXTURE = join(import.meta.dirname, '../../../fixtures/billing-sfdx/force-app');
const dirs = tempDirs();
afterAll(() => {
  dirs.cleanUp();
});

/** The zip file the mock org hands out for the members, each given as `Type:FullName`. */
async function retrieved(members: readonly string[]): Promise<Buffer> {
  const metadata = await metadataFromSource(FIXTURE);
  metadata.pollsBeforeDone = 0;
  const types = new Map<string, string[]>();
  for (const member of members) {
    const [type = '', fullName = ''] = member.split(':');
    types.set(type, [...(types.get(type) ?? []), fullName]);
  }
  const manifest = [...types]
    .map(
      ([type, names]) =>
        `<types>${names.map((name) => `<members>${name}</members>`).join('')}<name>${type}</name></types>`,
    )
    .join('');
  const started = await metadata.answer(
    `<soapenv:Body><retrieve><request>${manifest}</request></retrieve></soapenv:Body>`,
  );
  const id = /<id>([^<]+)<\/id>/.exec(started.body)?.[1] ?? '';
  const done = await metadata.answer(
    `<soapenv:Body><checkRetrieveStatus><asyncProcessId>${id}</asyncProcessId><includeZip>true</includeZip></checkRetrieveStatus></soapenv:Body>`,
  );
  return Buffer.from(/<zipFile>([^<]+)<\/zipFile>/.exec(done.body)?.[1] ?? '', 'base64');
}

const workDir = (): string => dirs.next();

/** Every file below a folder, relative to it, with forward slashes. */
const walk = (dir: string): string[] =>
  readdirSync(dir)
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path).map((inner) => `${name}/${inner}`) : [name];
    })
    .sort();

describe('the files of a retrieve', () => {
  it('are converted to the form a repository holds them in, with the paths below the package directory', async () => {
    const zip = await retrieved(['ApexTrigger:InvoiceTrigger', 'CustomObject:Invoice_Line__c']);
    const unpacked = await unpackRetrieve(zip, workDir());
    expect(unpacked.problems).toEqual([]);
    expect(unpacked.unresolved).toEqual([]);
    expect(unpacked.tree.files).toContain('triggers/InvoiceTrigger.trigger');
    expect(unpacked.tree.files).toContain('triggers/InvoiceTrigger.trigger-meta.xml');
    expect(unpacked.tree.files).toContain('objects/Invoice_Line__c/Invoice_Line__c.object-meta.xml');
    expect(unpacked.tree.files).toContain('objects/Invoice_Line__c/fields/Quantity__c.field-meta.xml');
    expect(unpacked.components.map((one) => `${one.type}:${one.fullName}`)).toEqual(
      expect.arrayContaining([
        'ApexTrigger:InvoiceTrigger',
        'CustomField:Invoice_Line__c.Quantity__c',
        'CustomObject:Invoice_Line__c',
        'ValidationRule:Invoice_Line__c.Price_Not_Negative',
      ]),
    );
    const trigger = Buffer.from(unpacked.tree.read('triggers/InvoiceTrigger.trigger')).toString('utf8');
    expect(trigger).toContain('trigger InvoiceTrigger on Invoice__c');
  });

  it('are the files of the fixture project, and the file of each object the project has only parts of', async () => {
    const zip = await retrieved([
      ...readFolders(FIXTURE, ['main/default/classes'])
        .tree.files.filter((path) => path.endsWith('.cls'))
        .map((path) => `ApexClass:${path.slice(path.lastIndexOf('/') + 1, -'.cls'.length)}`),
      'ApexComponent:InvoiceLinesTable',
      'ApexPage:InvoiceDetail',
      'ApexPage:InvoiceList',
      'ApexTrigger:InvoiceLineLimit',
      'ApexTrigger:InvoiceLineTrigger',
      'ApexTrigger:InvoiceTrigger',
      'AuraDefinitionBundle:invoiceNudge',
      'AuraDefinitionBundle:invoicePanel',
      'CustomApplication:Billing',
      'CustomLabels:CustomLabels',
      'CustomMetadata:Billing_Rule.Account_Limit',
      'CustomMetadata:Billing_Rule.Default',
      'CustomMetadata:Billing_Rule.Invoice_Amount',
      'CustomMetadata:Billing_Rule.Invoice_Late_Fee',
      'CustomMetadata:Billing_Rule.Invoice_Status',
      'CustomMetadata:Billing_Rule.Line_Amount',
      'CustomMetadata:Billing_Rule.Line_Quantity',
      'CustomObject:Account',
      'CustomObject:Billing_Rule__mdt',
      'CustomObject:Billing_Settings__c',
      'CustomObject:Invoice__c',
      'CustomObject:Invoice_Line__c',
      'CustomObject:Invoice_Paid__e',
      'CustomObject:Tax_Code__c',
      'CustomObject:User',
      'CustomPermission:Approve_Large_Invoices',
      'CustomTab:Invoice__c',
      'EmailTemplate:Billing',
      'EmailTemplate:Billing/Invoice_Lines_Summary',
      'EmailTemplate:Billing/Invoice_Overdue',
      'ExternalCredential:Billing_Gateway_Auth',
      'FlexiPage:Invoice_Record_Page',
      ...readFolders(FIXTURE, ['main/default/flows']).tree.files.map(
        (path) => `Flow:${path.slice(path.lastIndexOf('/') + 1, -'.flow-meta.xml'.length)}`,
      ),
      'GlobalValueSet:Billing_Region',
      'Layout:Invoice__c-Invoice Layout',
      'LightningComponentBundle:invoiceBadge',
      'LightningComponentBundle:invoiceSummary',
      'MutingPermissionSet:Invoice_No_Create',
      'NamedCredential:Billing_Gateway',
      'PermissionSet:Invoice_Manager',
      'PermissionSet:Invoice_Viewer',
      'PermissionSetGroup:Billing_Team',
      'Profile:Billing_Clerk',
      'QuickAction:Invoice__c.New_Line',
      'ReportType:Activities_of_an_Account',
      'ReportType:Campaigns_of_a_Contact',
      'ReportType:Cases_of_a_User',
      'ReportType:Invoices_with_Lines',
      'Workflow:Invoice__c',
      'Workflow:Invoice_Line__c',
    ]);
    const unpacked = await unpackRetrieve(zip, workDir());
    expect(unpacked.problems).toEqual([]);
    expect(unpacked.unresolved).toEqual([]);
    const fixture = readFolders(FIXTURE, ['main/default']).tree.files.map((path) => path.slice('main/default/'.length));
    expect(unpacked.tree.files.filter((path) => !fixture.includes(path))).toEqual([
      'objects/Account/Account.object-meta.xml',
      'objects/User/User.object-meta.xml',
    ]);
    expect(fixture.filter((path) => !unpacked.tree.files.includes(path))).toEqual([]);
    // Apex comes back byte for byte. XML is written again by the library and is compared by Phase 1, not here.
    for (const path of fixture.filter((one) => one.endsWith('.cls') || one.endsWith('.trigger'))) {
      expect(
        Buffer.from(unpacked.tree.read(path)).equals(
          readFolders(FIXTURE, ['main/default']).tree.read(`main/default/${path}`),
        ),
      ).toBe(true);
    }
  });

  it('are none for a retrieve that handed out nothing', async () => {
    const unpacked = await unpackRetrieve(await retrieved(['ApexClass:Gone']), workDir());
    expect(unpacked).toMatchObject({ components: [], problems: [], unresolved: [] });
    expect(unpacked.tree.files).toEqual([]);
  });

  it('name a file the library cannot place, and keep everything beside it', async () => {
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    zip.file('unpackaged/mysteries/Thing.mystery', 'what is this');
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.tree.files).toEqual([
      'triggers/InvoiceTrigger.trigger',
      'triggers/InvoiceTrigger.trigger-meta.xml',
    ]);
    expect(unpacked.problems.map((problem) => problem.at)).toEqual(['mysteries/Thing.mystery']);
    // No type keeps its files in a folder of that name. The folder is said, so that the org can be asked.
    expect(unpacked.problems[0]?.types).toEqual([]);
    expect(unpacked.problems[0]?.folder).toBe('mysteries');
  });

  it('say which types a file they cannot place can be of, by the folder it lies in', async () => {
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    zip.file('unpackaged/reports/Late/Thing.mystery', 'what is this');
    zip.file('unpackaged/classes/Thing.mystery', 'what is this');
    zip.file('unpackaged/Thing.mystery', 'what is this');
    zip.file('unpackaged/sharingRules/Thing.mystery', 'what is this');
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.problems.map(({ at, types, folder }) => [at, types, folder])).toEqual([
      // A file in no folder.
      ['Thing.mystery', [], null],
      ['classes/Thing.mystery', ['ApexClass'], 'classes'],
      ['reports/Late/Thing.mystery', ['Report', 'ReportFolder'], 'reports'],
      // A type is named with the types of its parts: the file can be one of the rules.
      [
        'sharingRules/Thing.mystery',
        ['SharingCriteriaRule', 'SharingGuestRule', 'SharingOwnerRule', 'SharingRules', 'SharingTerritoryRule'],
        'sharingRules',
      ],
    ]);
  });

  it('name a file whose type the library cannot tell, down to the file, and keep everything beside it', async () => {
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    zip.file('unpackaged/mysteries/deep/Thing.mystery-meta.xml', '<Mystery/>');
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.tree.files).toEqual([
      'triggers/InvoiceTrigger.trigger',
      'triggers/InvoiceTrigger.trigger-meta.xml',
    ]);
    expect(unpacked.problems.map((problem) => problem.at)).toEqual(['mysteries/deep/Thing.mystery-meta.xml']);
    expect(unpacked.problems[0]?.message).not.toContain('unpackaged/');
  });

  it('name a component that cannot be converted, and convert the others', async () => {
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    zip.file('unpackaged/objects/Broken__c.object', 'this is not XML <');
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.tree.files).toEqual([
      'triggers/InvoiceTrigger.trigger',
      'triggers/InvoiceTrigger.trigger-meta.xml',
    ]);
    // A component is no path of the retrieve: it has no folder.
    expect(unpacked.problems.map(({ at, types, folder }) => [at, types, folder])).toEqual([
      ['CustomObject Broken__c', ['CustomObject'], null],
    ]);
  });

  it('hold custom labels as one file, whatever the project around the work folder says about them', async () => {
    const labels = (names: readonly string[]): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<CustomLabels xmlns="http://soap.sforce.com/2006/04/metadata">\n${names
        .map(
          (name) =>
            `    <labels>\n        <fullName>${name}</fullName>\n        <language>en_US</language>\n        <protected>false</protected>\n        <shortDescription>${name}</shortDescription>\n        <value>${name}</value>\n    </labels>\n`,
        )
        .join('')}</CustomLabels>\n`;
    const zip = new JSZip();
    zip.file('unpackaged/package.xml', '<Package xmlns="http://soap.sforce.com/2006/04/metadata"/>');
    zip.file('unpackaged/labels/CustomLabels.labels', labels(['Greeting', 'Farewell']));

    // The work folder lies in the repository of a user, whose project asks for another layout of labels and of
    // permission sets, and the command runs there. The library looks for a project from the folder it writes to
    // upwards, and from the folder the process runs in.
    const repository = workDir();
    writeFileSync(
      join(repository, 'sfdx-project.json'),
      JSON.stringify({
        packageDirectories: [{ path: 'force-app', default: true }],
        sourceBehaviorOptions: ['decomposeCustomLabelsBeta2', 'decomposePermissionSetBeta2'],
      }),
    );
    const inside = join(repository, '.orglens', 'tmp', 'chunk-0');
    mkdirSync(inside, { recursive: true });
    const homeBefore = walk(homedir());

    const startedIn = process.cwd();
    process.chdir(repository);
    let unpacked: Awaited<ReturnType<typeof unpackRetrieve>>;
    try {
      unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), inside);
    } finally {
      process.chdir(startedIn);
    }
    expect(unpacked.problems).toEqual([]);
    expect(unpacked.tree.files).toEqual(['labels/CustomLabels.labels-meta.xml']);
    expect(unpacked.components.map((component) => `${component.type}:${component.fullName}`)).toEqual([
      'CustomLabel:Farewell',
      'CustomLabel:Greeting',
      'CustomLabels:CustomLabels',
    ]);
    const stored = Buffer.from(unpacked.tree.read('labels/CustomLabels.labels-meta.xml')).toString('utf8');
    expect(stored).toContain('<fullName>Greeting</fullName>');
    expect(stored).toContain('<fullName>Farewell</fullName>');
    // Nothing was written beside the work folder: not into the repository, and not into the home folder.
    expect(walk(repository).filter((file) => !file.startsWith('.orglens/tmp/chunk-0/'))).toEqual(['sfdx-project.json']);
    expect(walk(homedir())).toEqual(homeBefore);
  });

  it('are read from a zip file that has no entries for its folders', async () => {
    const whole = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    const flat = new JSZip();
    for (const [path, entry] of Object.entries(whole.files)) {
      if (!entry.dir) flat.file(path, await entry.async('nodebuffer'), { createFolders: false });
    }
    expect(Object.keys(flat.files).some((path) => path.endsWith('/'))).toBe(false);
    const unpacked = await unpackRetrieve(await flat.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.tree.files).toEqual([
      'triggers/InvoiceTrigger.trigger',
      'triggers/InvoiceTrigger.trigger-meta.xml',
    ]);
    expect(unpacked.problems).toEqual([]);
  });

  it('name what a zip file holds beside the folder of the retrieve, which is not read', async () => {
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    zip.file('elsewhere/classes/Stray.cls', 'public class Stray {}');
    zip.file('notes.txt', 'a note');
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.tree.files).toEqual([
      'triggers/InvoiceTrigger.trigger',
      'triggers/InvoiceTrigger.trigger-meta.xml',
    ]);
    expect(unpacked.problems).toEqual([
      {
        at: 'elsewhere',
        message: 'It is outside the folder "unpackaged" of the zip file, so it was not read.',
        types: [],
        folder: null,
      },
      {
        at: 'notes.txt',
        message: 'It is outside the folder "unpackaged" of the zip file, so it was not read.',
        types: [],
        folder: null,
      },
    ]);
  });

  it('name an entry of a zip file whose name starts with a slash, which is in no folder', async () => {
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    zip.file('/abs/classes/Stray.cls', 'public class Stray {}', { createFolders: false });
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), workDir());
    expect(unpacked.tree.files).toEqual([
      'triggers/InvoiceTrigger.trigger',
      'triggers/InvoiceTrigger.trigger-meta.xml',
    ]);
    expect(unpacked.problems).toEqual([
      {
        at: '/abs',
        message: 'It is outside the folder "unpackaged" of the zip file, so it was not read.',
        types: [],
        folder: null,
      },
    ]);
  });

  it('stay inside the work folder, whatever the names in the zip file say', async () => {
    const outer = workDir();
    const inside = join(outer, 'deep', 'work');
    mkdirSync(inside, { recursive: true });
    const zip = await JSZip.loadAsync(await retrieved(['ApexTrigger:InvoiceTrigger']));
    const meta = await zip.file('unpackaged/triggers/InvoiceTrigger.trigger-meta.xml')?.async('string');
    for (const name of ['unpackaged/triggers/../../../Up', 'unpackaged/../../Higher', '../../Outside']) {
      zip.file(`${name}.trigger`, 'trigger Up on Account (before insert) {}', { createFolders: false });
      zip.file(`${name}.trigger-meta.xml`, meta ?? '', { createFolders: false });
    }
    const unpacked = await unpackRetrieve(await zip.generateAsync({ type: 'nodebuffer' }), inside);
    expect(unpacked.tree.files).toContain('triggers/InvoiceTrigger.trigger');
    // Nothing was written above the work folder.
    expect(walk(outer).filter((file) => !file.startsWith('deep/work/'))).toEqual([]);
    for (const path of unpacked.tree.files) expect(path).not.toContain('..');
  });

  it('are not read from something that is not a zip file', async () => {
    await expect(unpackRetrieve(Buffer.from('<html>not a zip file</html>'), workDir())).rejects.toThrow(
      'It is not a zip file that can be read.',
    );
  });

  it('say nothing about the metadata when the work folder cannot be written', async () => {
    const dir = workDir();
    // Where the converted files go, there is a file.
    mkdirSync(join(dir, 'main'), { recursive: true });
    writeFileSync(join(dir, 'main', 'default'), 'in the way');
    const failed = await unpackRetrieve(await retrieved(['ApexTrigger:InvoiceTrigger']), dir).then(
      () => undefined,
      (error: unknown) => error as { code?: unknown; syscall?: unknown },
    );
    // A failure of the file system, which the engine reports as one of the workspace.
    expect(typeof failed?.code).toBe('string');
    expect(typeof failed?.syscall).toBe('string');
  });
});

describe('pathUnderName', () => {
  it('names the files of a component after its new name, and leaves every other part of the path', () => {
    const under = (path: string, from: string): string => pathUnderName(path, from, `alpha__${from}`);
    expect(under('classes/Thing.cls', 'Thing')).toBe('classes/alpha__Thing.cls');
    expect(under('classes/Thing.cls-meta.xml', 'Thing')).toBe('classes/alpha__Thing.cls-meta.xml');
    expect(under('aura/Grid/Grid.cmp', 'Grid')).toBe('aura/alpha__Grid/alpha__Grid.cmp');
    expect(under('aura/Grid/GridController.js', 'Grid')).toBe('aura/alpha__Grid/alpha__GridController.js');
    expect(under('aura/Grid/GridHelper.js', 'Grid')).toBe('aura/alpha__Grid/alpha__GridHelper.js');
    expect(under('lwc/grid/grid.js-meta.xml', 'grid')).toBe('lwc/alpha__grid/alpha__grid.js-meta.xml');
    // A file of a bundle that is not named after it keeps its name, so that what imports it still finds it.
    expect(under('lwc/grid/gridUtils.js', 'grid')).toBe('lwc/alpha__grid/gridUtils.js');
    expect(under('aura/Grid/styles.css', 'Grid')).toBe('aura/alpha__Grid/styles.css');
    // A name that only starts with the old one is another name.
    expect(under('classes/Things.cls', 'Thing')).toBe('classes/Things.cls');
    expect(under('classes/ThingController.cls', 'Thing')).toBe('classes/ThingController.cls');
    // Only right below the folder of the type, and right in the folder that takes the new name.
    expect(under('classes/classes.cls', 'classes')).toBe('classes/alpha__classes.cls');
    expect(under('staticresources/Banner/img/Banner/Banner.png', 'Banner')).toBe(
      'staticresources/alpha__Banner/img/Banner/Banner.png',
    );
    expect(under('lwc/grid/__tests__/grid.test.js', 'grid')).toBe('lwc/alpha__grid/__tests__/grid.test.js');
    expect(under('email/Mail/Welcome.email', 'Mail/Welcome')).toBe('email/Mail/Welcome.email');
    expect(foldersUnderName(['aura/Grid/Grid.cmp', 'aura/Grid/GridController.js'], 'Grid')).toEqual(['aura/Grid/']);
    expect(foldersUnderName(['classes/Grid.cls', 'classes/Grid.cls-meta.xml'], 'Grid')).toEqual([]);
  });

  it('gives files that the Salesforce library reads as the component of the new name', async () => {
    const bundles = ['main/default/aura/invoicePanel', 'main/default/lwc/invoiceBadge', 'main/default/classes'];
    const fixture = readFolders(FIXTURE, bundles).tree;
    const names: Readonly<Record<string, string>> = {
      aura: 'invoicePanel',
      lwc: 'invoiceBadge',
      classes: 'InvoiceService',
    };
    const dir = dirs.next();
    for (const path of fixture.files) {
      const folder = path.split('/')[2] ?? '';
      const from = names[folder] ?? '';
      if (folder === 'classes' && !path.includes(`/${from}.`)) continue;
      const to = join(dir, 'src', pathUnderName(path.slice('main/default/'.length), from, `alpha__${from}`));
      mkdirSync(join(to, '..'), { recursive: true });
      writeFileSync(to, fixture.read(path));
    }
    const resolved = await resolveComponents(readFolders(dir, ['src']).tree, ['src']);
    expect(resolved.components.map((one) => [one.type, one.fullName, one.files.length])).toEqual([
      ['ApexClass', 'alpha__InvoiceService', 2],
      ['AuraDefinitionBundle', 'alpha__invoicePanel', 4],
      ['LightningComponentBundle', 'alpha__invoiceBadge', 3],
    ]);
    expect(resolved.components.find((one) => one.type === 'AuraDefinitionBundle')?.files).toEqual([
      'src/aura/alpha__invoicePanel/alpha__invoicePanel.cmp',
      'src/aura/alpha__invoicePanel/alpha__invoicePanel.cmp-meta.xml',
      'src/aura/alpha__invoicePanel/alpha__invoicePanelController.js',
      'src/aura/alpha__invoicePanel/alpha__invoicePanelHelper.js',
    ]);
  });
});
