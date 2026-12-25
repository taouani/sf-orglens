/**
 * `list`: the components of a type that a snapshot holds (decision record 0243), asked through the workspace.
 *
 * The source is the fixture project. What it does not hold, such as a type of which the source has more than the
 * snapshot, is written into the database of a snapshot of it here.
 */
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ListReport } from '../src/api/list.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { engineVersion } from '../src/core/version.ts';
import { addInventory } from '../src/store/journal.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addCoverage, readCoverage, type TypeCoverage } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

async function failure(run: () => Promise<unknown>): Promise<Record<string, unknown>> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => Record<string, unknown> }).toJSON();
  }
  throw new Error('did not throw');
}

/** A report without the moment its snapshot was taken and the version of the engine that analysed it. */
const timeless = (report: ListReport): unknown => ({
  ...report,
  snapshot: { ...report.snapshot, finishedAt: 'TIME', analysedBy: 'VERSION' },
});

const names = (report: ListReport): (string | null)[] => report.components.map((one) => one.name);

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'listing the components of a type with %s',
  (name, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: name };
    let database = '';

    /** A workspace with a copy of the fixture project as the source `fixture`, and a snapshot of it. */
    async function setUp(): Promise<Workspace> {
      const root = temp.next();
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n',
      );
      database = join(root, '.orglens', 'orglens.db');
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('fixture');
      return workspace;
    }

    function inStore<T>(work: (store: Store) => T): T {
      const store = openStore({ path: database, driver });
      try {
        return store.write(() => work(store));
      } finally {
        store.close();
      }
    }

    /** The row of a type in the coverage of the snapshot, changed. */
    function cover(type: string, change: Partial<TypeCoverage>): void {
      inStore((store) => {
        const row = readCoverage(store, 1).find((one) => one.type === type);
        addCoverage(store, 1, {
          type,
          listed: 0,
          retrieved: 0,
          analysed: 0,
          listing: 'ok',
          note: null,
          ...row,
          ...change,
        });
      });
    }

    it('answers as the golden files say', async () => {
      const workspace = await setUp();
      const asked: readonly (readonly [string, string | undefined, string])[] = [
        ['ApexTrigger', undefined, 'triggers'],
        ['CustomField', 'Tax', 'fields-with-a-text'],
        ['Layout', undefined, 'layouts'],
      ];
      for (const [type, match, file] of asked) {
        const report = await workspace.list('fixture', type, { match });
        await expect(`${JSON.stringify(timeless(report), null, 2)}\n`).toMatchFileSnapshot(
          `./golden/list/${file}.json`,
        );
      }
    });

    it('lists every component of a type, sorted by key, and no part of one', async () => {
      const workspace = await setUp();
      const classes = await workspace.list('fixture', 'ApexClass');
      const keys = classes.components.map((one) => one.key);
      expect(classes).toMatchObject({ type: 'ApexClass', match: null, held: keys.length, complete: true });
      expect(keys).toContain('ApexClass:invoicebatch');
      expect(keys).toEqual([...keys].sort());
      // A method, a variable and an inner class have keys of the type too, with `#` before the part.
      expect(keys.filter((key) => key.includes('#'))).toEqual([]);
      expect(
        inStore((store) => store.all("SELECT key FROM component WHERE key LIKE 'ApexClass:invoicebatch#%'")).length,
      ).toBeGreaterThan(0);
      // What the source said of the type is what `coverage` says of it.
      const said = (await workspace.coverage('fixture')).types.find((one) => one.type === 'ApexClass');
      expect(said?.listed).toBeGreaterThan(1);
      expect(classes.coverage).toEqual({ listed: said?.listed, retrieved: said?.retrieved, listing: 'ok' });
      expect(classes.held).toBe(said?.retrieved);
      // Each has its name as the source spells it, its file, and whether it is a test.
      expect(classes.components.find((one) => one.key === 'ApexClass:invoicebatch')).toEqual({
        key: 'ApexClass:invoicebatch',
        type: 'ApexClass',
        name: 'InvoiceBatch',
        file: 'force-app/main/default/classes/InvoiceBatch.cls-meta.xml',
        test: false,
        package: null,
      });
      expect(classes.components.some((one) => one.test)).toBe(true);
      // The elements of a flow are no flows.
      const flows = await workspace.list('fixture', 'Flow');
      expect(flows.held).toBeGreaterThan(1);
      expect(flows.components.filter((one) => one.key.includes('#'))).toEqual([]);
    });

    it('lists what another component contains by its name under its own type', async () => {
      const workspace = await setUp();
      const coverage = (await workspace.coverage('fixture')).types;
      // A field and a rule of an object, a record of a custom metadata type, a label of the file of labels, and a
      // rule and an action of the workflow rules of an object.
      for (const type of [
        'CustomField',
        'ValidationRule',
        'RecordType',
        'FieldSet',
        'CustomMetadata',
        'CustomLabel',
        'WorkflowRule',
        'WorkflowFieldUpdate',
      ]) {
        const report = await workspace.list('fixture', type);
        expect([type, report.held]).toEqual([type, coverage.find((one) => one.type === type)?.retrieved]);
        expect([type, report.held > 0, report.components.every((one) => one.type === type)]).toEqual([
          type,
          true,
          true,
        ]);
      }
      expect(names(await workspace.list('fixture', 'CustomField'))).toContain('Invoice__c.Status__c');
      expect(names(await workspace.list('fixture', 'WorkflowRule'))).toContain('Invoice__c.Remind_When_Sent');
      // The object itself is listed once, and not with its fields.
      const objects = await workspace.list('fixture', 'CustomObject');
      expect(names(objects)).toContain('Invoice__c');
      expect(names(objects).filter((one) => one?.includes('.'))).toEqual([]);
      // An object of which the project holds only parts, here fields, is one the snapshot holds, with no file.
      const filed = objects.components.filter((one) => one.file !== null);
      expect(objects.components.filter((one) => one.file === null).map((one) => one.name)).toEqual(['Account', 'User']);
      expect(objects).toMatchObject({ held: filed.length + 2, complete: true });
      expect(objects.coverage).toEqual({ listed: filed.length, retrieved: filed.length, listing: 'ok' });
    });

    it('takes the type in any case', async () => {
      const workspace = await setUp();
      const classes = await workspace.list('fixture', 'ApexClass');
      for (const written of ['apexclass', 'APEXCLASS', '  ApexClass ']) {
        expect(await workspace.list('fixture', written)).toEqual(classes);
      }
      // Every type the source said something of is found so.
      for (const { type } of (await workspace.coverage('fixture')).types) {
        const report = await workspace.list('fixture', type.toUpperCase());
        expect([report.type, report.held > 0]).toEqual([type, true]);
      }
    });

    it('finds a type the source said nothing of by the components the snapshot holds of it', async () => {
      const workspace = await setUp();
      const fields = await workspace.list('fixture', 'CustomField');
      // The parts of an object that holds them in its own file are of types the source does not list. Here the source
      // is made to have said nothing of the fields.
      inStore((store) => {
        expect(
          store.run("DELETE FROM snapshot_type_coverage WHERE snapshot_id = 1 AND type = 'CustomField'").changes,
        ).toBe(1);
        // A type of which only another snapshot, or a reference, has a key is none of this snapshot.
        store.run("INSERT INTO component (key) VALUES ('Stranger:thing')");
      });
      for (const written of ['CustomField', 'customfield']) {
        expect(await workspace.list('fixture', written)).toEqual({ ...fields, coverage: null });
      }
      expect(fields).toMatchObject({ complete: true });
      expect(fields.held).toBeGreaterThan(1);
      const types = (await workspace.coverage('fixture')).types.map((one) => one.type);
      expect(types).not.toContain('CustomField');
      expect(await failure(() => workspace.list('fixture', 'Stranger'))).toMatchObject({
        code: 'TYPE_UNKNOWN',
        details: { type: 'Stranger', types: [...types, 'CustomField'].sort() },
      });
      // The hint names a type of both kinds.
      expect(await failure(() => workspace.list('fixture', 'customfiel'))).toMatchObject({
        hint: 'The types with that text in their names: CustomField.',
      });
    });

    it('keeps the components whose names hold a text, in any case', async () => {
      const workspace = await setUp();
      const all = await workspace.list('fixture', 'ApexClass');
      const some = await workspace.list('fixture', 'ApexClass', { match: 'batch' });
      expect(names(some)).toEqual(names(all).filter((one) => one?.toLowerCase().includes('batch')));
      expect(names(some)).toContain('InvoiceBatch');
      expect(some.components.length).toBeLessThan(all.components.length);
      // The number of the type and what the source said of it do not follow the text.
      expect(some).toMatchObject({ match: 'batch', held: all.held, coverage: all.coverage, complete: true });
      expect(names(await workspace.list('fixture', 'ApexClass', { match: 'BATCH' }))).toEqual(names(some));
      // The text is taken as it is given: a space, a dot and a hyphen are characters of a name.
      const fields = await workspace.list('fixture', 'CustomField', { match: 'invoice__c.' });
      expect(fields.components.length).toBeGreaterThan(1);
      expect(names(fields).every((one) => one?.toLowerCase().includes('invoice__c.'))).toBe(true);
      expect(names(await workspace.list('fixture', 'Layout', { match: 'c-invoice l' }))).toEqual([
        'Invoice__c-Invoice Layout',
      ]);
      expect(names(await workspace.list('fixture', 'Layout', { match: ' Layout' }))).toEqual([
        'Invoice__c-Invoice Layout',
      ]);
      expect(names(await workspace.list('fixture', 'Layout', { match: 'Layout ' }))).toEqual([]);
      // A text that no name holds gives no component, and is no error.
      expect(await workspace.list('fixture', 'ApexClass', { match: 'no such name' })).toMatchObject({
        match: 'no such name',
        held: all.held,
        complete: true,
        components: [],
      });
      // The key is not asked: the type and the folded name are no part of the name.
      expect(names(await workspace.list('fixture', 'ApexClass', { match: 'ApexClass:' }))).toEqual([]);
      expect(names(await workspace.list('fixture', 'ApexClass', { match: 'pex' }))).toEqual([]);
      expect(await failure(() => workspace.list('fixture', 'ApexClass', { match: '' }))).toMatchObject({
        code: 'INTERNAL',
      });
    });

    it('refuses a name that is no type, and lists nothing of a type the source has none of', async () => {
      const workspace = await setUp();
      const types = (await workspace.coverage('fixture')).types.map((one) => one.type).sort();
      // A slip of the pen is no empty list: the hint names the types that hold the text.
      expect(await failure(() => workspace.list('fixture', 'ApexClas'))).toEqual({
        code: 'TYPE_UNKNOWN',
        message: 'The snapshot knows no type "ApexClas".',
        hint: 'The types with that text in their names: ApexClass.',
        details: { type: 'ApexClas', snapshot: 1, types },
      });
      // The hint names up to eight types, in any case of the text, wherever in a name the text stands.
      const custom = types.filter((one) => one.includes('Custom'));
      expect(custom).toHaveLength(8);
      expect(await failure(() => workspace.list('fixture', 'CUSTO'))).toMatchObject({
        message: 'The snapshot knows no type "CUSTO".',
        hint: `The types with that text in their names: ${custom.join(', ')}.`,
        details: { type: 'CUSTO' },
      });
      expect(await failure(() => workspace.list('fixture', 'fieldupdat'))).toMatchObject({
        hint: 'The types with that text in their names: WorkflowFieldUpdate.',
      });
      // A text that more types hold, or none, or no text, leaves the list of them to `coverage`.
      cover('CustomSite', {});
      for (const written of ['custo', 'e', 'Nonsense', '', '  ']) {
        expect(await failure(() => workspace.list('fixture', written))).toMatchObject({
          code: 'TYPE_UNKNOWN',
          message: `The snapshot knows no type "${written.trim()}".`,
          hint: 'The types of the snapshot are shown by: orglens coverage fixture --snapshot 1',
          details: { type: written.trim(), types: [...types, 'CustomSite'].sort() },
        });
      }
      // So is a type of Salesforce that the project has no component of: a repository says nothing of it.
      expect(types).not.toContain('StaticResource');
      expect(await failure(() => workspace.list('fixture', 'StaticResource'))).toMatchObject({ code: 'TYPE_UNKNOWN' });
      // A type the source said it has no component of, as an org does, is an empty list.
      cover('StaticResource', {});
      expect(await workspace.list('fixture', 'staticresource', { match: 'logo' })).toMatchObject({
        type: 'StaticResource',
        match: 'logo',
        held: 0,
        coverage: { listed: 0, retrieved: 0, listing: 'ok' },
        complete: true,
        components: [],
      });
      // The source and the snapshot are checked as for every question.
      expect(await failure(() => workspace.list('fixture', 'ApexClass', { snapshot: 7 }))).toMatchObject({
        code: 'SNAPSHOT_NOT_FOUND',
      });
      expect(await failure(() => workspace.list('nowhere', 'ApexClass'))).toEqual(
        await failure(() => workspace.show('nowhere', 'InvoiceBatch')),
      );
    });

    it('says where the snapshot holds less of a type than the source has', async () => {
      const workspace = await setUp();
      const whole = await workspace.list('fixture', 'ApexTrigger');
      expect(whole).toMatchObject({ held: 3, coverage: { listed: 3, retrieved: 3, listing: 'ok' }, complete: true });
      // The source lists two more than came back.
      cover('ApexTrigger', { listed: 5 });
      expect(await workspace.list('fixture', 'ApexTrigger')).toEqual({
        ...whole,
        coverage: { listed: 5, retrieved: 3, listing: 'ok' },
        complete: false,
      });
      // It refused to list them, never lists them, or was not asked: how many it has is not known.
      for (const listing of ['failed', 'unlistable', 'excluded'] as const) {
        cover('ApexTrigger', { listed: 3, listing });
        expect(await workspace.list('fixture', 'ApexTrigger', { match: 'Line' })).toMatchObject({
          held: 3,
          coverage: { listed: 3, retrieved: 3, listing },
          complete: false,
        });
      }
      // More came back than the source listed: nothing it listed is missing.
      cover('ApexTrigger', { listed: 2, listing: 'ok' });
      expect(await workspace.list('fixture', 'ApexTrigger')).toEqual({
        ...whole,
        coverage: { listed: 2, retrieved: 3, listing: 'ok' },
      });
      // What counts is how many of those the source lists came back, not how many the snapshot holds: one it holds that
      // the source did not list, as an object that is there only through its fields, makes up for none that is missing.
      cover('ApexTrigger', { listed: 3, retrieved: 2, listing: 'ok' });
      expect(await workspace.list('fixture', 'ApexTrigger')).toEqual({
        ...whole,
        coverage: { listed: 3, retrieved: 2, listing: 'ok' },
        complete: false,
      });
      // A type the source has components of, none of which came back.
      cover('StaticResource', { listed: 4 });
      expect(await workspace.list('fixture', 'StaticResource')).toMatchObject({
        type: 'StaticResource',
        held: 0,
        coverage: { listed: 4, retrieved: 0, listing: 'ok' },
        complete: false,
        components: [],
      });
    });

    it('says which version of the engine analysed the snapshot, not which one answers', async () => {
      const workspace = await setUp();
      expect((await workspace.list('fixture', 'ApexTrigger')).snapshot.analysedBy).toBe(engineVersion());
      inStore((store) => store.run("UPDATE snapshot_analysis SET engine_version = '0.0.0-older'"));
      expect((await workspace.list('fixture', 'ApexTrigger')).snapshot.analysedBy).toBe('0.0.0-older');
    });

    it('says which components are of a managed package', async () => {
      const workspace = await setUp();
      inStore((store) => {
        addInventory(store, 1, [
          {
            type: 'ApexClass',
            fullName: 'InvoiceBatch',
            salesforceId: null,
            lastModifiedAt: null,
            namespacePrefix: 'kiln',
            manageableState: 'installed',
          },
        ]);
      });
      const classes = await workspace.list('fixture', 'ApexClass', { match: 'Invoice' });
      expect(classes.components.map((one) => [one.name, one.package])).toEqual(
        names(classes).map((one) => [one, one === 'InvoiceBatch' ? 'kiln' : null]),
      );
      expect(names(classes)).toContain('InvoiceBatch');
      expect(names(classes).length).toBeGreaterThan(1);
    });
  },
);
