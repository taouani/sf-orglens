/**
 * `list`: the components of a type that a snapshot holds (decision record 0243), asked through the workspace.
 *
 * The source is the fixture project. What it does not hold, such as a type of which the source has more than the
 * snapshot, is written into the database of a snapshot of it here.
 */
import { cpSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ListReport } from '../src/api/list.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { engineVersion } from '../src/core/version.ts';
import { addInventory } from '../src/store/journal.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addCoverage, addIssue, readCoverage, type SnapshotIssue, type TypeCoverage } from '../src/store/snapshots.ts';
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

/** What a snapshot says it may lack of a type, where it says nothing. */
const NOTHING: ListReport['mayLack'] = { readErrors: 0, analysisErrors: 0, notListed: 0 };

/** The types of the parts of an object that the fixture project holds, with one error each. */
const OF_AN_OBJECT = { CustomField: 1, FieldSet: 1, RecordType: 1, ValidationRule: 1 };

/** The same of the parts of a file of workflow rules. */
const OF_WORKFLOW_RULES = {
  WorkflowAlert: 1,
  WorkflowFieldUpdate: 1,
  WorkflowOutboundMessage: 1,
  WorkflowRule: 1,
  WorkflowTask: 1,
};

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'listing the components of a type with %s',
  (name, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: name };
    let database = '';

    /**
     * A workspace with a copy of the fixture project as the source `fixture`, and a snapshot of it. `prepare` changes
     * the copy before the snapshot is taken.
     */
    async function setUp(prepare?: (project: string) => void): Promise<Workspace> {
      const root = temp.next();
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
      prepare?.(join(root, 'project'));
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

    /** Adds an issue of the analysis to the snapshot, as the analysis stores one. */
    function analysisIssue(issue: SnapshotIssue): void {
      inStore((store) =>
        store.run(
          `INSERT INTO snapshot_issue (snapshot_id, severity, code, component_key, message, details, stage)
           VALUES (1, ?, ?, ?, ?, ?, 'analysis')`,
          issue.severity,
          issue.code,
          issue.componentKey,
          issue.message,
          issue.details === null ? null : JSON.stringify(issue.details),
        ),
      );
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

    /** The types of the snapshot whose lists count errors of the analysis, with how many each counts. */
    async function lacking(workspace: Workspace): Promise<Record<string, number>> {
      const found: Record<string, number> = {};
      for (const { type } of inStore((store) => readCoverage(store, 1))) {
        const { complete, mayLack } = await workspace.list('fixture', type);
        expect(mayLack, type).toMatchObject({ readErrors: 0, notListed: 0 });
        expect(complete, type).toBe(mayLack.analysisErrors === 0);
        if (mayLack.analysisErrors > 0) found[type] = mayLack.analysisErrors;
      }
      return found;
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
          hint: 'The types the source lists components of are shown by: orglens coverage fixture --snapshot 1. With --json, this error names every type that can be asked for.',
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

    it('calls every list of the fixture project whole', async () => {
      const workspace = await setUp();
      const types = new Set((await workspace.coverage('fixture')).types.map((one) => one.type));
      for (const { key } of inStore((store) => store.all("SELECT key FROM component WHERE instr(key, '#') = 0"))) {
        types.add(String(key).slice(0, String(key).indexOf(':')));
      }
      expect(types.size).toBeGreaterThan(30);
      for (const type of types) {
        const list = await workspace.list('fixture', type);
        expect(list, type).toMatchObject({ complete: true, mayLack: NOTHING });
        // The snapshot holds what came back, and what stands in the files of others besides.
        if (list.coverage !== null) expect(list.held, type).toBeGreaterThanOrEqual(list.coverage.retrieved);
      }
    });

    it('says that the snapshot holds one of two components whose names differ only in case', async () => {
      // A second folder of the project holds a class whose name is that of another in capital letters. The two are one
      // to Salesforce and have one key, so the analysis keeps one (`KEY_COLLISION`), and the counts of the source do
      // not show it: both were read.
      const workspace = await setUp((project) => {
        writeFileSync(
          join(project, 'sfdx-project.json'),
          JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }, { path: 'kiln' }] }),
        );
        const classes = join(project, 'force-app', 'main', 'default', 'classes');
        mkdirSync(join(project, 'kiln', 'main', 'default', 'classes'), { recursive: true });
        for (const ending of ['.cls', '.cls-meta.xml']) {
          cpSync(
            join(classes, `InvoiceBatch${ending}`),
            join(project, 'kiln', 'main', 'default', 'classes', `INVOICEBATCH${ending}`),
          );
        }
      });
      const classes = await workspace.list('fixture', 'ApexClass');
      const said = classes.coverage ?? { listed: 0, retrieved: 0 };
      expect(said).toMatchObject({ listed: said.retrieved, listing: 'ok' });
      expect(classes).toMatchObject({
        held: said.retrieved - 1,
        mayLack: { ...NOTHING, analysisErrors: 1 },
        complete: false,
      });
      expect(names(classes).filter((one) => one?.toLowerCase() === 'invoicebatch')).toHaveLength(1);
      // The error is about a key of the classes, so the list of another type lacks nothing.
      expect(await workspace.list('fixture', 'ApexTrigger')).toMatchObject({ mayLack: NOTHING, complete: true });
    });

    it('says that the snapshot holds fewer components than came back, also where no issue says why', async () => {
      const workspace = await setUp();
      const triggers = await workspace.list('fixture', 'ApexTrigger');
      expect(triggers).toMatchObject({ held: 3, coverage: { listed: 3, retrieved: 3 }, complete: true });
      // As many as came back, and one more than came back: an object the snapshot holds only parts of is such a one.
      cover('ApexTrigger', { listed: 2, retrieved: 2 });
      expect(await workspace.list('fixture', 'ApexTrigger')).toMatchObject({ held: 3, complete: true });
      cover('ApexTrigger', { listed: 4, retrieved: 4 });
      expect(await workspace.list('fixture', 'ApexTrigger')).toMatchObject({
        held: 3,
        coverage: { listed: 4, retrieved: 4, listing: 'ok' },
        mayLack: NOTHING,
        complete: false,
      });
    });

    it('counts an error of the reading for the types it names, and for every type where it names none', async () => {
      // A class without its file of metadata is an error that names the two types of Apex. A file of metadata without
      // its class could not be read as metadata, and nothing says what it is of.
      const workspace = await setUp((project) => {
        const classes = join(project, 'force-app', 'main', 'default', 'classes');
        cpSync(join(classes, 'InvoiceBatch.cls'), join(classes, 'Adrift.cls'));
        cpSync(join(classes, 'InvoiceBatch.cls-meta.xml'), join(classes, 'Astray.cls-meta.xml'));
      });
      const codes = (await workspace.coverage('fixture')).issues
        .filter((issue) => issue.stage === 'read' && issue.severity === 'error')
        .map((issue) => issue.code);
      expect(codes.sort()).toEqual(['APEX_FILE_UNRESOLVED', 'RESOLVE_FAILED']);
      for (const [type, readErrors] of [
        ['ApexClass', 2],
        ['ApexTrigger', 2],
        ['Flow', 1],
        ['CustomField', 1],
      ] as const) {
        const list = await workspace.list('fixture', type);
        expect(list, type).toMatchObject({ mayLack: { ...NOTHING, readErrors }, complete: false });
        // The counts say nothing of it: every component the source resolved came back.
        expect(list.coverage?.retrieved, type).toBe(list.coverage?.listed);
      }
      expect(names(await workspace.list('fixture', 'ApexClass', { match: 'a' }))).not.toContain('Adrift');
    });

    it('leaves to the counts what the listing tells, and counts what an org writes as a warning', async () => {
      const workspace = await setUp();
      const reading = (severity: SnapshotIssue['severity'], code: string, details: SnapshotIssue['details']): void => {
        inStore((store) => {
          addIssue(store, 1, { severity, code, message: 'Made for the test.', componentKey: null, details });
        });
      };
      const count = async (type: string): Promise<number> => {
        const list = await workspace.list('fixture', type);
        expect(list.complete, type).toBe(list.mayLack.readErrors === 0);
        return list.mayLack.readErrors;
      };
      const counts = async (): Promise<number[]> => [await count('ApexClass'), await count('EmailFolder')];
      // A component that was listed and did not come back, a listing that failed and a retrieve that failed are in the
      // counts of the type: `retrieved` is below `listed`, or the listing is not `ok`.
      reading('error', 'NOT_RETRIEVED', { type: 'ApexClass', name: 'InvoiceBatch', tier: 'logic' });
      reading('error', 'LISTING_FAILED', { type: 'EmailFolder', tier: 'logic' });
      reading('error', 'RETRIEVE_FAILED', { tier: 'logic' });
      // A warning or a note of a repository says of nothing that it is missing.
      reading('warning', 'FILES_NOT_METADATA', { count: 1, paths: ['notes.txt'] });
      reading('info', 'COMMIT_UNKNOWN', null);
      expect(await counts()).toEqual([0, 0]);
      // A snapshot of an org writes as a warning what is an error in the logic tier, for a type outside it (decision
      // record 0046): a folder it could not read as metadata, with the types the folder can hold.
      reading('warning', 'RESOLVE_FAILED', { at: 'email/Billing', types: ['EmailFolder'], tier: 'other' });
      expect(await counts()).toEqual([0, 1]);
      // An error that names several types counts for each, and one that names none for every type.
      reading('error', 'RESOLVE_FAILED', { at: 'main', types: ['ApexClass', 'EmailFolder'], tier: 'logic' });
      expect(await counts()).toEqual([1, 2]);
      reading('error', 'RESOLVE_FAILED', { at: 'classes/A.cls-meta.xml' });
      expect(await counts()).toEqual([2, 3]);
      // An error names its type as `type` or among `types`.
      reading('error', 'RESOLVE_FAILED', { at: 'email', type: 'EmailFolder' });
      expect(await counts()).toEqual([2, 4]);
      // One of the first three that names no type is in no count, but for a retrieve that failed.
      reading('error', 'NOT_RETRIEVED', { tier: 'logic' });
      reading('error', 'LISTING_FAILED', null);
      expect(await counts()).toEqual([4, 6]);
    });

    it('counts an error about the file of a component for the types of the parts such a file can hold', async () => {
      // A file of workflow rules that is cut off gives no rule, and the counts of the rules do not show it.
      let whole = 0;
      const workspace = await setUp((project) => {
        const file = join(project, 'force-app', 'main', 'default', 'workflows', 'Invoice_Line__c.workflow-meta.xml');
        const text = readFileSync(file, 'utf8');
        whole = text.split('<rules>').length - 1;
        writeFileSync(file, text.slice(0, text.indexOf('<rules>')));
      });
      expect(whole).toBeGreaterThan(0);
      const rules = await workspace.list('fixture', 'WorkflowRule');
      expect(names(rules).filter((one) => one?.startsWith('Invoice_Line__c.'))).toEqual([]);
      expect(rules.coverage?.retrieved).toBe(rules.coverage?.listed);
      expect(rules).toMatchObject({ mayLack: { analysisErrors: 1 }, complete: false });
      // An action can stand in such a file too. The file itself is in the list of its type, and no other type lacks
      // anything.
      expect(await lacking(workspace)).toEqual(OF_WORKFLOW_RULES);
      expect(names(await workspace.list('fixture', 'Workflow'))).toContain('Invoice_Line__c');
    });

    it('counts a file that the Salesforce library cannot read for every type, as the reading says it', async () => {
      const workspace = await setUp((project) => {
        const file = join(project, 'force-app', 'main', 'default', 'workflows', 'Invoice_Line__c.workflow-meta.xml');
        const text = readFileSync(file, 'utf8');
        writeFileSync(file, text.slice(0, text.indexOf('<rules>') + 20));
      });
      // The error of the reading and that of the analysis name the component in their texts, and no type and no file.
      expect((await workspace.list('fixture', 'ApexClass')).mayLack).toEqual({
        ...NOTHING,
        readErrors: 1,
        analysisErrors: 1,
      });
      // The reader of the engine says it of the file once more, for the types of its parts.
      expect((await workspace.list('fixture', 'WorkflowRule')).mayLack).toEqual({
        ...NOTHING,
        readErrors: 1,
        analysisErrors: 2,
      });
    });

    it('counts a file whose root element is not that of its component, which the error names', async () => {
      const workspace = await setUp((project) => {
        const main = join(project, 'force-app', 'main', 'default');
        // The library takes a file of a field without `-meta.xml` for a file of the object.
        const field = join(main, 'objects', 'Invoice__c', 'fields', 'Footnote__c.field');
        renameSync(`${field}-meta.xml`, field);
        const rules = join(main, 'workflows', 'Invoice_Line__c.workflow-meta.xml');
        writeFileSync(rules, readFileSync(rules, 'utf8').replaceAll(/(<\/?)Workflow\b/g, '$1Workflov'));
      });
      const fields = await workspace.list('fixture', 'CustomField');
      expect(names(fields)).not.toContain('Invoice__c.Footnote__c');
      expect(fields.coverage?.retrieved).toBe(fields.coverage?.listed);
      expect(fields.held).toBe(fields.coverage?.retrieved);
      expect(await lacking(workspace)).toEqual({
        ...OF_AN_OBJECT,
        ...OF_WORKFLOW_RULES,
      });
    });

    it('counts a file of labels, and none of a component whose file holds no other', async () => {
      const workspace = await setUp((project) => {
        const main = join(project, 'force-app', 'main', 'default');
        for (const [folder, file] of [
          ['labels', 'CustomLabels.labels-meta.xml'],
          ['layouts', 'Invoice__c-Invoice Layout.layout-meta.xml'],
          ['classes', 'InvoiceBatch.cls'],
        ] as const) {
          const path = join(main, folder, file);
          const text = readFileSync(path, 'utf8');
          writeFileSync(path, text.slice(0, Math.floor((text.length * 2) / 3)));
        }
        // An element of a flow whose name no key can hold is no flow that is missing.
        const flow = join(main, 'flows', 'Invoice_After_Save.flow-meta.xml');
        const text = readFileSync(flow, 'utf8');
        writeFileSync(flow, text.replace('<name>Update_Account</name>', '<name>Update_Account&#9;x</name>'));
      });
      const errors = (await workspace.coverage('fixture')).issues.filter((issue) => issue.severity === 'error');
      expect(errors.map((issue) => issue.code).sort()).toEqual([
        'APEX_MALFORMED',
        'KEY_INVALID',
        'XML_MALFORMED',
        'XML_MALFORMED',
      ]);
      expect(await lacking(workspace)).toEqual({ CustomLabel: 1 });
      // The layout and the class are in the lists of their types, whatever is known of them.
      expect(names(await workspace.list('fixture', 'Layout'))).toEqual(['Invoice__c-Invoice Layout']);
      expect(names(await workspace.list('fixture', 'ApexClass'))).toContain('InvoiceBatch');
      expect(names(await workspace.list('fixture', 'Flow'))).toContain('Invoice_After_Save');
    });

    it('counts a stray file in the folder of an object for the parts of an object alone', async () => {
      // Nothing is missing here. The analysis reads the file as metadata of the object, and does not tell it from one
      // that lost its content.
      const workspace = await setUp((project) => {
        writeFileSync(join(project, 'force-app', 'main', 'default', 'objects', 'Invoice__c', 'fields', '.gitkeep'), '');
      });
      expect(await lacking(workspace)).toEqual(OF_AN_OBJECT);
    });

    it('counts only the errors of the analysis that can have cost a component of the type', async () => {
      const workspace = await setUp();
      const count = async (type: string): Promise<number> => {
        const list = await workspace.list('fixture', type);
        expect(list.complete, type).toBe(list.mayLack.analysisErrors === 0);
        expect(list.mayLack, type).toMatchObject({ readErrors: 0, notListed: 0 });
        return list.mayLack.analysisErrors;
      };
      const counts = async (): Promise<number[]> =>
        Promise.all(['ApexClass', 'CustomField', 'Flow', 'Layout'].map(async (type) => count(type)));
      const main = 'force-app/main/default';
      const error = (code: string, componentKey: string | null, details: SnapshotIssue['details'] = null): void => {
        analysisIssue({ severity: 'error', code, message: 'Made for the test.', componentKey, details });
      };
      expect(await counts()).toEqual([0, 0, 0, 0]);
      // An error about a component whose file holds no other costs no component: the class is in the list.
      error('APEX_MALFORMED', 'ApexClass:invoicebatch');
      error('ANALYSIS_FAILED', 'Flow:invoice_after_save', { type: 'Flow', path: null });
      error('XML_MALFORMED', null, { path: `${main}/flows/Invoice_After_Save.flow-meta.xml`, line: 1, column: 1 });
      // A reference that the analysis missed is no component that it missed, also of an object.
      error('REFERENCE_MISSED', 'Layout:invoice__c-invoice layout');
      error('REFERENCE_MISSED', 'CustomObject:invoice__c');
      // A part after `#` is a component of no type, and so is one whose name no key can hold.
      error('METADATA_UNEXPECTED', 'Flow:invoice_after_save#element:check_result');
      error('KEY_INVALID', null, { type: 'Flow', path: 'flows/A.flow-meta.xml', part: 'element of a Flow' });
      // Neither does a warning or a note, whatever it is about.
      analysisIssue({
        severity: 'warning',
        code: 'NAME_NOT_READ',
        message: 'Made.',
        componentKey: null,
        details: null,
      });
      analysisIssue({
        severity: 'info',
        code: 'XML_BARE_AMPERSAND',
        message: 'Made.',
        componentKey: null,
        details: null,
      });
      expect(await counts()).toEqual([0, 0, 0, 0]);
      // A name that no key can hold counts for the type the error names.
      error('KEY_INVALID', null, { type: 'Layout', path: 'layouts/A.layout-meta.xml' });
      expect(await counts()).toEqual([0, 0, 0, 1]);
      // Two names of one key count for the type of the key, and a part after `#` is a component of no type.
      error('KEY_COLLISION', 'CustomField:invoice__c.amount__c', { kept: 'A', dropped: 'a' });
      error('KEY_COLLISION', 'Flow:invoice_after_save#element:check_result', { kept: 'A', dropped: 'a' });
      error('KEY_COLLISION', 'FlowDefinition:invoice_after_save', { kept: 'A', dropped: 'a' });
      // A type can have the name of another with a digit after it, as `Territory2` has, which sorts before the colon.
      error('KEY_COLLISION', 'Flow2:invoice_after_save', { kept: 'A', dropped: 'a' });
      expect(await counts()).toEqual([0, 1, 0, 1]);
      // An error about an object, or about a file of one, counts for the types of its parts, as an element without a
      // name does.
      error('METADATA_UNEXPECTED', 'CustomObject:invoice__c', { path: 'objects/A.object', line: 2, column: 1 });
      error('METADATA_UNEXPECTED', null, {
        path: `${main}/objects/Invoice__c/Invoice__c.object-meta.xml`,
        line: 4,
        column: 5,
      });
      expect(await counts()).toEqual([0, 3, 0, 1]);
      // One about a file that belongs to no component counts for every type, and so does one that names no file, and a
      // name of which the error does not say the type.
      error('XML_MALFORMED', null, { path: 'objects/A.object', line: 1, column: 1 });
      expect(await counts()).toEqual([1, 4, 1, 2]);
      error('FILES_NOT_PLACED', null, { count: 1, paths: ['classes/A.cls'] });
      error('KEY_INVALID', null);
      expect(await counts()).toEqual([3, 6, 3, 4]);
      // The analysis does not read a Lightning page, so nothing says that its file holds no other component.
      error('FILE_UNREADABLE', null, { path: `${main}/flexipages/Invoice_Record_Page.flexipage-meta.xml` });
      expect(await counts()).toEqual([4, 7, 4, 5]);
    });

    it('counts an error about a file for every type where another version of OrgLens analysed the snapshot', async () => {
      const workspace = await setUp((project) => {
        const file = join(
          project,
          'force-app',
          'main',
          'default',
          'layouts',
          'Invoice__c-Invoice Layout.layout-meta.xml',
        );
        writeFileSync(file, readFileSync(file, 'utf8').slice(0, 200));
      });
      expect(await lacking(workspace)).toEqual({});
      inStore((store) => store.run("UPDATE snapshot_analysis SET engine_version = '0.0.1'"));
      expect(await lacking(workspace)).toMatchObject({ ApexClass: 1, CustomField: 1, Layout: 1 });
    });

    it('finds a text in a name in whatever way its letters are written', async () => {
      // A layout is named as a person names it. Its name has a letter with an accent as one character, and a word in
      // capital Greek letters, whose last letter has a form of its own in small letters.
      const name = 'Invoice__c-Caf\u00e9 \u03a3\u039f\u03a6\u039f\u03a3 Layout';
      const workspace = await setUp((project) => {
        const layouts = join(project, 'force-app', 'main', 'default', 'layouts');
        cpSync(join(layouts, 'Invoice__c-Invoice Layout.layout-meta.xml'), join(layouts, `${name}.layout-meta.xml`));
      });
      const found = async (match: string): Promise<(string | undefined)[]> =>
        names(await workspace.list('fixture', 'Layout', { match })).map((one) => one?.normalize('NFC'));
      // The accent as a character of its own, in capital letters, and the Greek word in small letters, with the form
      // of the last letter and without it.
      for (const match of [
        'CAFE\u0301',
        'caf\u00e9',
        '\u03c3\u03bf\u03c6\u03bf\u03c2',
        '\u03c3\u03bf\u03c6\u03bf\u03c3 lay',
      ]) {
        expect(await found(match), match).toEqual([name]);
      }
      expect(await found('cafe ')).toEqual([]);
    });

    it('has no line of the coverage for a type whose components stand unread in the file of another', async () => {
      // A repository in the metadata format keeps the parts of an object in its file. The analysis reads the fields
      // and counts them, and reads neither the list views nor the custom links, which nothing counts.
      const root = temp.next();
      mkdirSync(join(root, 'repo', 'src', 'objects'), { recursive: true });
      writeFileSync(
        join(root, 'repo', 'src', 'objects', 'Crate__c.object'),
        [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<CustomObject xmlns="http://soap.sforce.com/2006/04/metadata">',
          '    <fields><fullName>Hinge__c</fullName><label>Hinge</label><length>20</length><type>Text</type></fields>',
          '    <label>Crate</label>',
          '    <listViews><fullName>Spare</fullName><filterScope>Everything</filterScope><label>Spare</label></listViews>',
          '    <nameField><label>Crate Name</label><type>Text</type></nameField>',
          '    <pluralLabel>Crates</pluralLabel>',
          '    <sharingModel>ReadWrite</sharingModel>',
          '    <webLinks><fullName>Print_Slip</fullName><availability>online</availability>',
          '        <displayType>button</displayType><linkType>url</linkType><masterLabel>Print slip</masterLabel>',
          '        <openType>newWindow</openType><protected>false</protected><url>https://example.com/</url></webLinks>',
          '</CustomObject>',
          '',
        ].join('\n'),
      );
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "repo"\npaths = ["src"]\n',
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('fixture');
      const lines = (await workspace.coverage('fixture')).types.map((one) => one.type);
      expect(lines).toEqual(['CustomField', 'CustomObject']);
      expect(await workspace.list('fixture', 'CustomField')).toMatchObject({
        held: 1,
        coverage: { listed: 0, retrieved: 0, listing: 'ok' },
        complete: true,
      });
      for (const [type, name] of [
        ['ListView', 'Crate__c.Spare'],
        ['WebLink', 'Crate__c.Print_Slip'],
      ] as const) {
        const list = await workspace.list('fixture', type);
        expect(list).toMatchObject({ held: 1, coverage: null, mayLack: NOTHING, complete: true });
        expect(names(list)).toEqual([name]);
      }
      // The error of a name that is no type lists them with the types the coverage has a line of.
      expect((await failure(() => workspace.list('fixture', 'Flow')))['details']).toMatchObject({
        types: ['CustomField', 'CustomObject', 'ListView', 'WebLink'],
      });
    });
  },
);
