/**
 * The cross-check of a snapshot of an org: the Dependency API of a mock org is read with the snapshot, and what
 * it reports is held against the analysis (decision record 0045).
 *
 * The mock org holds the fixture project. Its Dependency API reports what the answer key of the project, which
 * is written by hand, has for a formula, and what it has for Apex, which this phase does not analyse. Of the
 * files of Phase 2, it reports what the test org reports (`helpers/fixture-dependencies.ts`).
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { workspacePaths } from '../src/api/layout.ts';
import { takeOrgSnapshot, type OrgSnapshotTuning, type SnapshotProgress } from '../src/api/org-snapshot.ts';
import type { CoverageReport } from '../src/api/snapshot.ts';
import { openWorkspace } from '../src/api/workspace.ts';
import type { OrgSource } from '../src/core/config/config.ts';
import { DEPENDENCY_OBJECT, EVERY_VERSION_OBJECT, FLOW_VERSION_OBJECT } from '../src/sources/dependency-api.ts';
import { REFERENCE_CODES } from '../src/store/analysis.ts';
import { readDependencyRows, writeDependencies } from '../src/store/dependencies.ts';
import { openStore } from '../src/store/open.ts';
import { addIssue } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import { BESIDES_THE_KEY, fixtureDependencyRows, keyedPairs } from './helpers/fixture-dependencies.ts';
import { flowThatReads, PROCESS_INSTANCE } from './helpers/flow-objects.ts';
import { besidesAccess, besidesKnownGap } from './helpers/known-gap.ts';
import {
  dependencyRow,
  mockDependencies,
  type MockDependencies,
  type MockDependencyRow,
} from './helpers/mock-dependencies.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';
import { DRAFT_CHANGES, DRAFT_ONLY_FIELD, FLOW_WITH_DRAFT } from './live/deploy-fixture.ts';

const WHOLE = join(FIXTURES_DIR, 'billing-sfdx', 'force-app');
const ORG_ID = '00Dxx0000000001EAA';
const UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const CONFIG = `schema_version = 1\n\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\n`;

/** The rule whose formula the second org of these tests hands out without one of its names. */
const RULE = 'ValidationRule:invoice__c.tax_rate_matches_code';
const RULE_FILE = 'main/default/objects/Invoice__c/validationRules/Tax_Rate_Matches_Code.validationRule-meta.xml';
/** A flow of the project with an Apex action, and the name of its class as the flow holds it (decision record 0202). */
const ACTION_FLOW_FILE = 'main/default/flows/Invoice_Object_Name.flow-meta.xml';
const ACTION_NAME = '<actionName>RecordObjectAction</actionName>';
const TAKEN_OUT = 'CustomField:invoice__c.tax_code_name__c';
/** The flow whose file another org of these tests hands out without one of its fields, and that field. */
const FLOW = 'Flow:invoice_before_save';
const FLOW_FILE = 'main/default/flows/Invoice_Before_Save.flow-meta.xml';
const TAKEN_FROM_FLOW = 'CustomField:invoice__c.legacy_code__c';
/**
 * The pairs of the analysis that the mock org does not report, though they are of a kind the test org reports: two the
 * test org did not report either, a field whose token another class holds and a describe names, and an object that is
 * only the type of a `when` (decision record 0100), the object that DML writes of records that only a text names,
 * which the test org did not report in run 48 either (decision record 0157), and the page the application assigns,
 * which the mock org does not report, as what the test org reports of an application was not measured (decision
 * record 0160).
 */
const ONLY_ORGLENS = [
  { from: 'ApexClass:dynamicaccess', to: 'CustomField:invoice__c.amount__c' },
  { from: 'ApexClass:invoiceresaver', to: 'CustomObject:invoice__c' },
  { from: 'ApexClass:parsertorture', to: 'CustomObject:invoice_line__c' },
  { from: 'CustomApplication:billing', to: 'FlexiPage:invoice_record_page' },
];
/** The class whose file another org of these tests hands out without one of its fields, and that field. */
const HANDLER = 'ApexClass:invoicetriggerhandler';
const HANDLER_FILE = 'main/default/classes/InvoiceTriggerHandler.cls';
const TAKEN_FROM_CLASS = 'CustomField:account.risk_score__c';
const SUMMARY = 'LightningComponentBundle:invoicesummary';
const SUMMARY_FILE = 'main/default/lwc/invoiceSummary/invoiceSummary.js';
const TAKEN_FROM_COMPONENT = 'CustomField:invoice__c.amount__c';
/** The file of the flow that some orgs of these tests hold a draft of, beside its active version. */
const DRAFTED_FILE = `main/default/flows/${FLOW_WITH_DRAFT}.flow-meta.xml`;

const rowsOf = fixtureDependencyRows;

const dirs = tempDirs();
const copies = tempDirs();
let mock: MockOrg;
let metadata: MockMetadata;
let dependencies: MockDependencies;

beforeAll(async () => {
  mock = await startMockOrg();
});
afterAll(async () => {
  await mock.close();
  copies.cleanUp();
});
beforeEach(async () => {
  metadata = await metadataFromSource(WHOLE);
  dependencies = mockDependencies(rowsOf(metadata));
  mock.metadata = metadata;
  mock.dependencies = dependencies;
  mock.sessions.add('valid-session');
  await seedCliLogin({
    username: 'zoe@example.com',
    alias: 'main',
    orgId: ORG_ID,
    instanceUrl: mock.url,
    accessToken: 'valid-session',
  });
});
afterEach(async () => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.intercept = null;
  mock.dependencies = null;
  await forgetCliLogins();
  dirs.cleanUp();
});

function workspaceDir(): string {
  const dir = dirs.next();
  writeFileSync(join(dir, 'orglens.toml'), CONFIG);
  return dir;
}

/**
 * The queries a snapshot of the mock org asks for the rows of the Dependency API, where no answer is near the
 * limit: the query for every row, one for each of the 17 types that are known to refer and of the 2 others the rows
 * show, a record of a custom metadata type and a field set, and one for the rest (decision record 0069). The number
 * is written out, so that a reading that asks more is seen here.
 */
const QUERIES_FOR_ROWS = 21;
/** The queries for the versions of the flows of an org that lists a flow: `FlowDefinition`, then `Flow`. */
const QUERIES_FOR_VERSIONS = 2;

/** The requests for rows of the Dependency API, and every other request that is a query. */
const queryPaths = (): string[] => [
  ...new Set(mock.requests.filter((request) => request.path.includes('query')).map((request) => request.path)),
];
/** The issues of the reading, without the warning about the access settings that every snapshot here holds. */
const ofReading = (report: CoverageReport): string[] =>
  besidesAccess(report.issues)
    .filter((issue) => issue.stage === 'read')
    .map((issue) => `${issue.severity} ${issue.code}`);

/**
 * Makes the mock org hold a draft of a flow beside its active version, as the test org does after the step that
 * sends the draft. The Dependency API has the rows of both versions, each with the id of its version: the rows of
 * the draft carry the id the org lists the flow with, and one more of them names the field only the draft reads.
 */
async function orgWithDraft(): Promise<{
  readonly activeId: string;
  readonly ofActive: readonly MockDependencyRow[];
  readonly ofDraft: readonly MockDependencyRow[];
}> {
  const copy = join(copies.next(), 'force-app');
  cpSync(WHOLE, copy, { recursive: true });
  const file = join(copy, DRAFTED_FILE);
  const active = readFileSync(file, 'utf8');
  writeFileSync(
    file,
    DRAFT_CHANGES.reduce((text, [from, to]) => text.replace(from, to), active),
  );
  metadata = await metadataFromSource(copy);
  metadata.flowVersions.set(FLOW_WITH_DRAFT, { latest: 2, older: new Map([[1, active]]) });
  mock.metadata = metadata;
  const activeId = metadata.versionIdOf(FLOW_WITH_DRAFT, 1) ?? '';
  const ofFlow = rowsOf(metadata).filter(
    (row) => row['MetadataComponentType'] === 'Flow' && row['MetadataComponentName'] === FLOW_WITH_DRAFT,
  );
  const onlyOfDraft = dependencyRow(metadata, ['Flow', FLOW_WITH_DRAFT], ['CustomField', DRAFT_ONLY_FIELD]);
  const ofActive = ofFlow.map((row) => ({ ...row, MetadataComponentId: activeId }));
  dependencies = mockDependencies([...rowsOf(metadata), onlyOfDraft, ...ofActive]);
  mock.dependencies = dependencies;
  return { activeId, ofActive, ofDraft: [...ofFlow, onlyOfDraft] };
}
/** The issues of the analysis, without the one warning about a flow that every analysis of the project holds. */
const ofAnalysis = (report: CoverageReport): string[] =>
  besidesKnownGap(report.issues.filter((issue) => issue.stage === 'analysis')).map(
    (issue) => `${issue.severity} ${issue.code}`,
  );

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'the cross-check of a snapshot of an org with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };
    const databaseOf = (dir: string): string => join(dir, '.orglens', 'orglens.db');

    /** Takes a snapshot the way the workspace does, with the numbers a test sets. */
    async function snap(
      dir: string,
      options: {
        crossCheck?: boolean;
        tuning?: Partial<OrgSnapshotTuning>;
        onProgress?: (event: SnapshotProgress) => void;
      } = {},
    ): Promise<CoverageReport> {
      const workspace = await openWorkspace({ root: dir, env });
      const source = (await workspace.sources.list()).find((one) => one.name === 'prod') as OrgSource;
      mkdirSync(join(dir, '.orglens'), { recursive: true });
      return takeOrgSnapshot({
        paths: workspacePaths(dir),
        source,
        linked: undefined,
        env,
        openStore: () => openStore({ path: databaseOf(dir), driver }),
        crossCheck: options.crossCheck,
        onProgress: options.onProgress,
        tuning: { pollFirstMs: 5, ...options.tuning },
      });
    }

    const count = (dir: string, sql: string): number => {
      const store = openStore({ path: databaseOf(dir), driver, readOnly: true });
      try {
        return Number(store.get(sql)?.['n']);
      } finally {
        store.close();
      }
    };

    it('holds what Salesforce reports against the analysis, and finds every pair of the fixture project', async () => {
      const dir = workspaceDir();
      const workspace = await openWorkspace({ root: dir, env });
      const report = await workspace.snapshot('prod');
      const pairs = keyedPairs();
      const ofPhase3 = pairs.filter((pair) => pair.phase === 3);
      // The three rows to an object that the key has no entry for, the eight of Phase 3 and the three of the class of
      // the gate whose aggregate query groups lines by the status of their invoice, which run 58 showed.
      const rows = pairs.length + BESIDES_THE_KEY;
      expect(BESIDES_THE_KEY).toBe(14);

      expect(report.snapshot.status).toBe('complete');
      expect(besidesKnownGap(besidesAccess(report.issues))).toEqual([]);
      expect(report.analysis?.complete).toBe(true);
      // Two queries for the versions of the flows, then the query for every row, one for each type of component
      // that refers and one for the rest. No answer is near the limit here, and the first does not stand for the
      // org however few rows it holds (decision record 0069).
      const where = dependencies.queries.slice(QUERIES_FOR_VERSIONS).map((soql) => soql.split(' WHERE ')[1] ?? '');
      expect(dependencies.queries[0]).toContain(` FROM ${FLOW_VERSION_OBJECT}`);
      expect(dependencies.queries[1]).toContain(` FROM ${EVERY_VERSION_OBJECT}`);
      expect(where[0]).toBe('');
      expect(where.slice(1, -1).every((one) => /^MetadataComponentType = '\w+'$/.test(one))).toBe(true);
      expect(where.at(-1)).toMatch(/^MetadataComponentType NOT IN \(/);
      expect(dependencies.queries).toHaveLength(QUERIES_FOR_VERSIONS + QUERIES_FOR_ROWS);
      expect(report.crossCheck).toEqual({
        state: 'whole',
        readAt: expect.stringMatching(UTC) as string,
        requests: QUERIES_FOR_VERSIONS + QUERIES_FOR_ROWS,
        rows,
        queriesCutOff: 0,
        queriesFailed: 0,
        queriesNotProven: 0,
        code: null,
        comparison: {
          rows,
          // Every row is from a type whose rows are compared: Apex, the components and the pages as well
          // (decision record 0100).
          rowsNotAnalysed: 0,
          notAnalysed: [],
          // Every end of a row is a component the org listed, found by its id, or a standard object by its name.
          rowsNotMatched: 0,
          notListed: [],
          fromNotListed: [],
          rowsNotHeld: 0,
          // The project has one version of each flow, which is the one the snapshot holds.
          rowsOtherVersion: 0,
          rowsCompared: rows,
          pairs: rows,
          agreed: pairs.length,
          // The two rows from a rule to an object, where the analysis has the field and the record of it, the row
          // from the email template to the object whose fields it names, and the four rows from Apex to an object
          // that a path passes, where the analysis has a field of it.
          coveredByPart: 7,
          missed: [],
          // What a merge field of a page and an expression of an Aura component name, which is not read.
          notRead: [
            { from: 'ApexPage:invoicelist', to: 'CustomField:invoice__c.amount__c' },
            { from: 'ApexPage:invoicelist', to: 'CustomObject:invoice__c' },
            { from: 'AuraDefinitionBundle:invoicepanel', to: 'CustomField:invoice__c.status__c' },
          ],
          // The type of the rows of a query with an aggregate function, which holds no metadata, as the test org
          // reports it from the three classes that name it (decision record 0110). They are no issue. The mock org
          // lists it among its objects, as the test org does, and the analysis takes it for no object all the same
          // (decision record 0172).
          noMetadata: [
            { from: 'ApexClass:invoicelinetally', to: 'CustomObject:aggregateresult' },
            { from: 'ApexClass:invoicetriggerhandler', to: 'CustomObject:aggregateresult' },
            { from: 'ApexClass:parsertorture', to: 'CustomObject:aggregateresult' },
          ],
          // The Visualforce component of the fixture project names no controller, and the template that holds it names
          // what the mock org reports of it (decision record 0198).
          throughComponent: [],
          // Of the Aura components of the fixture project, one holds a Lightning web component that holds nothing: none
          // reaches a component in two steps (decision record 0199).
          throughBundle: [],
          // The mock org does not report the object a lookup of a flow leads to: whether the test org reports it is
          // measured by "Live org" first (decision record 0159).
          throughLookup: [],
          // Nor does it report the page the application assigns to the invoice (decision record 0160).
          byApplication: [],
          // The status of the line, which the aggregate query does not read and whose name it reads through the
          // lookup of the line, as the test org reported it in run 58 (decision record 0172).
          ofAggregate: [{ from: 'ApexClass:invoicelinetally', to: 'CustomField:invoice_line__c.status__c' }],
          // The fixture project has no flow that names a lookup of several objects and no knowledge article type, and
          // the mock org reports no pair of either kind (decision record 0193).
          polymorphic: [],
          recordPage: [],
          // The fixture project goes through no relationship whose end is not known (decision record 0183).
          notFollowed: [],
          onlyOrgLens: ONLY_ORGLENS,
          notReported: expect.any(Array) as unknown[],
        },
      });
      // The fixture project is made to have something of every kind. The pairs of Phase 3 are those the test org
      // reported in run 31 of "Live org" (`docs/research/phase-3/real-org.md`, section 3), and 14 from the two
      // classes of Phase 4, which the rules of `fixture-dependencies.ts` give and no run has measured yet, 2 of them to
      // the custom label and the page a class names (decision record 0136), 2 from the trigger of the gate whose
      // statement starts with `Trigger.`, which the same rules give (decision record 0155), 3 from the class of the
      // gate whose aggregate query groups lines by the status of their invoice, which run 58 measured, and 3 from the
      // class of the gate whose loop over records of custom metadata reads two of their fields (decision record 0171),
      // which the same rules give and no run has measured yet.
      const from = (type: string): number => ofPhase3.filter((pair) => pair.from[0] === type).length;
      expect([
        from('ApexClass'),
        from('ApexTrigger'),
        from('LightningComponentBundle'),
        from('AuraDefinitionBundle'),
        from('ApexPage'),
      ]).toEqual([181, 8, 8, 4, 4]);
      expect(pairs.length - ofPhase3.length).toBeGreaterThan(40);
      expect(pairs.filter((pair) => pair.from[0] === 'Flow').length).toBeGreaterThan(40);
      // What the analysis has and the API never reports is counted by its reason, and is no issue. The mock org
      // reports every formula, also the one of a rule that is not active and the one in a default value. Of the
      // workflow rules, it reports what the test org reports: the custom fields the formula of a field update
      // reads. Of the records of custom metadata types, the type, and of a record type, nothing. Of a flow, what
      // the test org reports: not a flow it starts, not a record type a condition names in a text, and not a field
      // of a custom setting or a custom permission that only a formula names. Of an email template, its custom
      // fields and their object. Of a report type and a quick action, nothing: that was not measured. Of a named
      // credential, nothing, as the test org (decision record 0097). Of Apex, the components and the pages, what the
      // test org reports (decision record 0100). Of an application, nothing: the object of its override and its tab
      // have their reasons, and the page is listed (decision record 0160). Of the page layout, what the test org
      // reported in run 83: the page and the custom fields, but not those that only a related list shows or is sorted
      // by, which have the last reason, `other` (decision record 0228).
      const reasons = report.crossCheck?.comparison?.notReported.map((one) => one.reason);
      expect(reasons).toEqual([
        'action-override',
        'application-tab',
        'controlling-field',
        'credential',
        'custom-metadata',
        'field-attribute',
        'field-update',
        'global-variable',
        'inherited',
        'lookup',
        'lookup-filter',
        'name-in-text',
        'other',
        'override',
        'permission',
        'quick-action',
        'record-type',
        'report-type',
        'roll-up-summary',
        'standard-field',
        'standard-object',
        'subflow',
        'value-set',
        'workflow-action',
        'workflow-rule',
      ]);
      // The two fields a Lightning web component names in `field-name` and the two of `force:recordData` of the Aura
      // component, `TriggerHandler` to the handler whose override it calls, and the trigger to `TriggerHandler`.
      const pairsOf = (reason: string): number | undefined =>
        report.crossCheck?.comparison?.notReported.find((one) => one.reason === reason)?.pairs;
      expect([pairsOf('field-attribute'), pairsOf('override'), pairsOf('inherited')]).toEqual([4, 1, 1]);
      // What the profile, the permission sets, the muting permission set and the group of the project name (decision
      // record 0125), with the layout that the profile assigns: the API reports none of it.
      expect(pairsOf('permission')).toBe(41);
      expect(pairsOf('other')).toBe(3);

      // Only metadata is read: three objects of the Tooling API are queried, the versions of the flows first, and
      // nothing else is.
      expect(dependencies.queries.slice(0, QUERIES_FOR_VERSIONS)).toEqual([
        `SELECT Id, DeveloperName, NamespacePrefix, ActiveVersionId, LatestVersionId FROM ${FLOW_VERSION_OBJECT}`,
        `SELECT Id, DefinitionId FROM ${EVERY_VERSION_OBJECT}`,
      ]);
      for (const soql of dependencies.queries.slice(QUERIES_FOR_VERSIONS)) {
        expect(soql).toMatch(new RegExp(` FROM ${DEPENDENCY_OBJECT}(?: WHERE |$)`));
      }
      expect(DEPENDENCY_OBJECT).toBe('MetadataComponentDependency');
      expect(FLOW_VERSION_OBJECT).toBe('FlowDefinition');
      expect(EVERY_VERSION_OBJECT).toBe('Flow');
      expect(queryPaths()).toEqual(['/services/data/v66.0/tooling/query']);

      // The rows are kept as Salesforce wrote them, and none of them became a reference.
      expect(count(dir, 'SELECT count(*) AS n FROM snapshot_dependency')).toBe(rows);
      // The store keeps the origin as a number: every reference is of a parser of the engine.
      const parsers = Object.entries(REFERENCE_CODES.origin)
        .filter(([name]) => name.startsWith('parser:'))
        .map(([, code]) => code);
      expect(count(dir, 'SELECT count(*) AS n FROM reference')).toBeGreaterThan(0);
      expect(count(dir, `SELECT count(*) AS n FROM reference WHERE origin NOT IN (${parsers.join(', ')})`)).toBe(0);
      // The coverage of the snapshot says the same later.
      // Only `snapshot` says whether it took a snapshot, and of an org it always does (decision record 0215).
      const { unchanged, ...covered } = report;
      expect(unchanged).toBe(false);
      expect(await workspace.coverage('prod')).toEqual(covered);
    });

    it('answers an impact question the same with and without the rows of the API', async () => {
      const withRows = workspaceDir();
      const without = workspaceDir();
      await snap(withRows);
      await snap(without, { crossCheck: false });
      // A class refers to this field, and the API has a row for it. An answer shows the class by the reference the
      // analysis of its code found, and never by the row.
      const ask = async (dir: string): Promise<unknown> => {
        const answer = await (await openWorkspace({ root: dir, env })).impact('prod', 'Invoice__c.Amount__c');
        return {
          ...answer,
          snapshot: { ...answer.snapshot, analysedAt: 'TIME', startedAt: 'TIME', finishedAt: 'TIME' },
        };
      };
      const answer = await ask(withRows);
      expect(JSON.stringify(answer)).toContain('"origin":"parser:apex"');
      expect(JSON.stringify(answer)).not.toContain('dependency-api');
      expect(answer).toEqual(await ask(without));
      expect(count(without, 'SELECT count(*) AS n FROM snapshot_dependency_reading')).toBe(0);
      expect((await (await openWorkspace({ root: without, env })).coverage('prod')).crossCheck).toBeNull();
    });

    it('finds a pair that is taken out of the result of the analysis on purpose, and calls the analysis incomplete', async () => {
      // The org hands out the rule with a formula that does not name the field any more. Its Dependency API
      // still reports the reference: for this test, Salesforce knows something the analysis cannot find.
      const copy = join(copies.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      const file = join(copy, RULE_FILE);
      const formula = readFileSync(file, 'utf8');
      expect(formula.split('Tax_Code_Name__c')).toHaveLength(3);
      writeFileSync(file, formula.replaceAll('Tax_Code_Name__c', '&quot;no name&quot;'));
      metadata = await metadataFromSource(copy);
      mock.metadata = metadata;
      dependencies = mockDependencies(rowsOf(metadata));
      mock.dependencies = dependencies;

      const dir = workspaceDir();
      const workspace = await openWorkspace({ root: dir, env });
      const report = await workspace.snapshot('prod');
      // Everything was read. What is not complete is the analysis.
      expect(report.snapshot.status).toBe('complete');
      expect(ofReading(report)).toEqual([]);
      expect(report.analysis?.complete).toBe(false);
      expect(report.crossCheck?.comparison).toMatchObject({
        missed: [{ from: RULE, to: TAKEN_OUT }],
        onlyOrgLens: ONLY_ORGLENS,
      });
      expect(besidesKnownGap(report.issues.filter((issue) => issue.stage === 'analysis'))).toEqual([
        {
          stage: 'analysis',
          severity: 'error',
          code: 'REFERENCE_MISSED',
          message: `Salesforce reports that ${RULE} refers to ${TAKEN_OUT}, and the analysis found no such reference.`,
          component: RULE,
          details: { from: RULE, to: TAKEN_OUT, origin: 'dependency-api' },
        },
      ]);
      // An answer about the field says that it can miss something, and does not show the rule as found.
      const answer = await workspace.impact('prod', 'Invoice__c.Tax_Code_Name__c');
      expect(answer.mayMiss).toBe(true);
      expect(answer.complete).toBe(false);
      expect(answer.results.map((result) => result.key)).not.toContain(RULE);

      // A second analysis compares again, from the rows the snapshot holds: the org is not asked.
      const asked = mock.requests.length;
      const again = await workspace.analyse('prod');
      expect(mock.requests.length).toBe(asked);
      expect(again.crossCheck).toEqual(report.crossCheck);
      expect(ofAnalysis(again)).toEqual(['error REFERENCE_MISSED']);
    });

    it('finds a pair that is taken out of a class on purpose, and calls the analysis incomplete', async () => {
      // The org hands out the class with a write of another field of the account. Its Dependency API still reports
      // the field the class of the project writes. Rows name a class, so the pair is of the class, not of its method.
      // An answer counts classes as analysed, so the pair is an error (decision record 0101).
      const copy = join(copies.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      const file = join(copy, HANDLER_FILE);
      const code = readFileSync(file, 'utf8');
      expect(code.split('Risk_Score__c')).toHaveLength(2);
      writeFileSync(file, code.replace('Risk_Score__c = score', 'Name = String.valueOf(score)'));
      metadata = await metadataFromSource(copy);
      mock.metadata = metadata;
      dependencies = mockDependencies(rowsOf(metadata));
      mock.dependencies = dependencies;

      const workspace = await openWorkspace({ root: workspaceDir(), env });
      const report = await workspace.snapshot('prod');
      expect(report.snapshot.status).toBe('complete');
      expect(ofReading(report)).toEqual([]);
      expect(report.analysis?.complete).toBe(false);
      expect(report.crossCheck?.comparison).toMatchObject({
        missed: [{ from: HANDLER, to: TAKEN_FROM_CLASS }],
        onlyOrgLens: ONLY_ORGLENS,
      });
      expect(report.issues.filter((issue) => issue.code === 'REFERENCE_MISSED')).toEqual([
        {
          stage: 'analysis',
          severity: 'error',
          code: 'REFERENCE_MISSED',
          message: `Salesforce reports that ${HANDLER} refers to ${TAKEN_FROM_CLASS}, and the analysis found no such reference.`,
          component: HANDLER,
          details: { from: HANDLER, to: TAKEN_FROM_CLASS, origin: 'dependency-api' },
        },
      ]);
      // An answer about the field says that it can miss something, and does not show the class as found. An error of
      // the analysis bears on every answer.
      const answer = await workspace.impact('prod', 'Account.Risk_Score__c');
      expect(answer).toMatchObject({ complete: false, mayMiss: true, notCovered: { analysisErrors: 1 } });
      expect(answer.results.map((result) => result.key)).not.toContain(HANDLER);
      expect(await workspace.impact('prod', 'Invoice__c.Status__c')).toMatchObject({
        mayMiss: true,
        notCovered: { analysisErrors: 1 },
      });
    });

    it('finds a pair that is taken out of a Lightning web component on purpose, as a warning that bears where its target is', async () => {
      // The org hands out the component with an import of the object in place of the field. Its Dependency API still
      // reports the field. An answer reads the type only in part, so the pair is a warning (decision record 0101).
      const questions = ['Invoice__c.Amount__c', 'Invoice__c.Status__c'];
      const whole = await openWorkspace({ root: workspaceDir(), env });
      await whole.snapshot('prod');
      const warningsBefore = await Promise.all(
        questions.map(async (question) => (await whole.impact('prod', question)).notCovered.analysisWarnings),
      );
      const copy = join(copies.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      const file = join(copy, SUMMARY_FILE);
      const code = readFileSync(file, 'utf8');
      expect(code.split('Invoice__c.Amount__c')).toHaveLength(2);
      writeFileSync(file, code.replace("'@salesforce/schema/Invoice__c.Amount__c'", "'@salesforce/schema/Invoice__c'"));
      metadata = await metadataFromSource(copy);
      mock.metadata = metadata;
      dependencies = mockDependencies(rowsOf(metadata));
      mock.dependencies = dependencies;

      const workspace = await openWorkspace({ root: workspaceDir(), env });
      const report = await workspace.snapshot('prod');
      expect(report.snapshot.status).toBe('complete');
      expect(report.analysis?.complete).toBe(true);
      expect(report.crossCheck?.comparison).toMatchObject({ missed: [{ from: SUMMARY, to: TAKEN_FROM_COMPONENT }] });
      expect(report.issues.filter((issue) => issue.code === 'REFERENCE_MISSED')).toEqual([
        {
          stage: 'analysis',
          severity: 'warning',
          code: 'REFERENCE_MISSED',
          message: `Salesforce reports that ${SUMMARY} refers to ${TAKEN_FROM_COMPONENT}, and the analysis found no such reference. An answer counts the type LightningComponentBundle as read only in part.`,
          component: SUMMARY,
          details: { from: SUMMARY, to: TAKEN_FROM_COMPONENT, origin: 'dependency-api' },
        },
      ]);
      // The warning bears on an answer about the field, which finds the component only through the methods it calls, and
      // not on one about another field. Neither says that it may miss something of a type it covers.
      const [answer, other] = await Promise.all(questions.map(async (question) => workspace.impact('prod', question)));
      expect([answer?.mayMiss, other?.mayMiss]).toEqual([false, false]);
      expect(answer?.results.find((result) => result.key === SUMMARY)?.depth).toBeGreaterThan(1);
      expect([answer?.notCovered.analysisWarnings, other?.notCovered.analysisWarnings]).toEqual([
        (warningsBefore[0] ?? 0) + 1,
        warningsBefore[1],
      ]);
    });

    /** The rows of three email templates the org does not list: to a field, to a rule that names it, and beyond. */
    const notListedRows = (): MockDependencyRow[] => [
      dependencyRow(metadata, ['EmailTemplate', 'Receipt_Note'], ['CustomField', 'Invoice__c.Amount__c']),
      dependencyRow(metadata, ['EmailTemplate', 'Glow_Note'], ['ValidationRule', 'Invoice__c.Locked_When_Paid']),
      dependencyRow(metadata, ['EmailTemplate', 'Lamp_Note'], ['ApexClass', 'InvoicePageExtension']),
    ];
    const RECEIPT = { type: 'EmailTemplate', name: 'Receipt_Note', refersTo: TAKEN_FROM_COMPONENT };
    const GLOW = { type: 'EmailTemplate', name: 'Glow_Note', refersTo: 'ValidationRule:invoice__c.locked_when_paid' };
    const LAMP = { type: 'EmailTemplate', name: 'Lamp_Note', refersTo: 'ApexClass:invoicepageextension' };

    it('names in an answer the component the org did not list that Salesforce reports to refer to it', async () => {
      // The org holds email templates that it does not list, as an org does of a template of a folder its listing
      // does not go through. Its Dependency API reports what each refers to (decision record 0226): the field, a rule
      // that an answer about the field finds first, and the class it finds last.
      const questions = ['Invoice__c.Amount__c', 'Invoice__c.Legacy_Code__c'];
      const whole = await openWorkspace({ root: workspaceDir(), env });
      await whole.snapshot('prod');
      const before = await Promise.all(questions.map(async (question) => whole.impact('prod', question)));
      expect(before.map((answer) => answer.notCovered.notListed)).toEqual([[], []]);
      const last = Math.max(...(before[0]?.results.map((result) => result.depth) ?? []));
      expect(before[0]?.results.find((result) => result.key === GLOW.refersTo)?.depth).toBe(1);
      expect(before[0]?.results.find((result) => result.key === LAMP.refersTo)?.depth).toBe(last);
      expect(last).toBeGreaterThan(1);

      dependencies = mockDependencies([...rowsOf(metadata), ...notListedRows()]);
      mock.dependencies = dependencies;
      const workspace = await openWorkspace({ root: workspaceDir(), env });
      const report = await workspace.snapshot('prod');
      // The snapshot is what the org handed out, and the analysis read all of it: neither is less for it.
      expect(report.snapshot.status).toBe('complete');
      expect(report.analysis?.complete).toBe(true);
      expect(report.crossCheck?.comparison).toMatchObject({
        missed: [],
        // The reading asked for the rows of the templates to the end, so Salesforce reports no more of them.
        notListed: [{ type: 'EmailTemplate', components: 3, rows: 3, whole: true }],
        fromNotListed: [
          { type: 'EmailTemplate', name: 'Glow_Note', to: GLOW.refersTo },
          { type: 'EmailTemplate', name: 'Lamp_Note', to: LAMP.refersTo },
          { type: 'EmailTemplate', name: 'Receipt_Note', to: TAKEN_FROM_COMPONENT },
        ],
      });
      expect(report.issues.filter((issue) => issue.code === 'NOT_LISTED')).toContainEqual({
        stage: 'analysis',
        severity: 'warning',
        code: 'NOT_LISTED',
        message: `Salesforce reports that a component of the type EmailTemplate, which it names "Receipt_Note", refers to ${TAKEN_FROM_COMPONENT}. The org listed no component with its id, so the snapshot does not hold it.`,
        component: null,
        details: { type: 'EmailTemplate', name: 'Receipt_Note', to: TAKEN_FROM_COMPONENT, origin: 'dependency-api' },
      });
      expect(report.issues.filter((issue) => issue.code === 'NOT_LISTED')).toHaveLength(3);
      // The list of the type says that Salesforce reports three components of it that the snapshot does not hold, and
      // the list of another type lacks nothing (decision record 0243).
      const nothing = { readErrors: 0, analysisErrors: 0, notListed: 0 };
      expect(await workspace.list('prod', 'EmailTemplate')).toMatchObject({
        mayLack: { ...nothing, notListed: 3 },
        complete: false,
      });
      expect(await workspace.list('prod', 'ApexClass')).toMatchObject({ mayLack: nothing, complete: true });
      // A snapshot of the org as it was before, without the rows of the templates, lacks nothing of the type.
      expect(await whole.list('prod', 'EmailTemplate')).toMatchObject({ mayLack: nothing, complete: true });
      // An answer about the field names the templates apart from its results, and says that it may miss something.
      // One about another field does not, and the warnings are counted with neither.
      const [answer, other] = await Promise.all(questions.map(async (question) => workspace.impact('prod', question)));
      expect(answer).toMatchObject({
        complete: false,
        mayMiss: true,
        beyondDepth: false,
        notCovered: {
          notListed: [GLOW, LAMP, RECEIPT],
          notListedCutOff: [],
          analysisWarnings: before[0]?.notCovered.analysisWarnings,
        },
      });
      expect(answer?.results.map((result) => result.key)).toEqual(before[0]?.results.map((result) => result.key));
      expect(other).toMatchObject({
        mayMiss: before[1]?.mayMiss,
        notCovered: { notListed: [], notListedCutOff: [], analysisWarnings: before[1]?.notCovered.analysisWarnings },
      });
      // With a depth, a template that refers to a result of the last depth is beyond it, as a component the snapshot
      // holds would be: it is not named, and the answer says that references lead further. Nothing of the snapshot
      // leads further than the last depth, so only the template says so there.
      const amount = questions[0] ?? '';
      // A warning of a template that is not named is counted with the other warnings no more than one that is.
      const without = await whole.impact('prod', amount, { depth: 1 });
      const shallow = await workspace.impact('prod', amount, { depth: 1 });
      expect(shallow).toMatchObject({
        beyondDepth: true,
        mayMiss: true,
        notCovered: { notListed: [RECEIPT], analysisWarnings: without.notCovered.analysisWarnings },
      });
      const wholeToTheLast = await whole.impact('prod', amount, { depth: last });
      expect(wholeToTheLast.beyondDepth).toBe(false);
      const toTheLast = await workspace.impact('prod', amount, { depth: last });
      expect(toTheLast).toMatchObject({
        beyondDepth: true,
        notCovered: { notListed: [GLOW, RECEIPT], analysisWarnings: wholeToTheLast.notCovered.analysisWarnings },
      });
      const onePast = await workspace.impact('prod', amount, { depth: last + 1 });
      expect(onePast).toMatchObject({ beyondDepth: false, notCovered: { notListed: [GLOW, LAMP, RECEIPT] } });
      // What the field refers to is another question: no walk goes from a component the snapshot does not hold.
      const outgoing = await workspace.impact('prod', amount, { outgoing: true });
      expect(outgoing.notCovered.notListed).toEqual([]);
      // An analysis without the org finds the same.
      const again = await workspace.analyse('prod');
      expect(again.issues.filter((issue) => issue.code === 'NOT_LISTED')).toHaveLength(3);
    });

    it('counts in the list of a type each component the org did not list, whatever it refers to', async () => {
      // Two templates of two folders have one name, one of them refers to two components, and a third refers only to a
      // class the org does not list either. The warnings of the analysis name each name once for each component of the
      // snapshot it refers to, and the snapshot holds none of the three templates (decision record 0243).
      const receipt = dependencyRow(
        metadata,
        ['EmailTemplate', 'Receipt_Note'],
        ['CustomField', 'Invoice__c.Amount__c'],
      );
      dependencies = mockDependencies([
        ...rowsOf(metadata),
        receipt,
        { ...receipt, MetadataComponentId: '0Zzxx0000000001AAA' },
        dependencyRow(metadata, ['EmailTemplate', 'Receipt_Note'], ['ApexClass', 'InvoiceBatch']),
        dependencyRow(metadata, ['EmailTemplate', 'Glow_Note'], ['ApexClass', 'Adrift']),
      ]);
      mock.dependencies = dependencies;
      const workspace = await openWorkspace({ root: workspaceDir(), env });
      const report = await workspace.snapshot('prod');
      expect(report.issues.filter((issue) => issue.code === 'NOT_LISTED')).toHaveLength(2);
      expect(await workspace.list('prod', 'EmailTemplate')).toMatchObject({
        mayLack: { readErrors: 0, analysisErrors: 0, notListed: 3 },
        complete: false,
      });
    });

    it('says of no reference that it leads further for a template the answer names all the same', async () => {
      // One template the org did not list refers to the field and to the class the answer finds last. With the depth
      // of that class, the answer names the template for the field, as it finds a component of the snapshot that
      // refers to both once, and nothing leads further.
      dependencies = mockDependencies([
        ...rowsOf(metadata),
        dependencyRow(metadata, ['EmailTemplate', 'Receipt_Note'], ['CustomField', 'Invoice__c.Amount__c']),
        dependencyRow(metadata, ['EmailTemplate', 'Receipt_Note'], ['ApexClass', 'InvoicePageExtension']),
      ]);
      mock.dependencies = dependencies;
      const workspace = await openWorkspace({ root: workspaceDir(), env });
      await workspace.snapshot('prod');
      const amount = 'Invoice__c.Amount__c';
      const all = await workspace.impact('prod', amount);
      const last = Math.max(...all.results.map((result) => result.depth));
      expect(all.results.find((result) => result.key === LAMP.refersTo)?.depth).toBe(last);
      expect(all.notCovered.notListed).toEqual([{ ...RECEIPT, refersTo: LAMP.refersTo }, RECEIPT]);
      const toTheLast = await workspace.impact('prod', amount, { depth: last });
      expect(toTheLast).toMatchObject({ beyondDepth: false, mayMiss: true, notCovered: { notListed: [RECEIPT] } });
    });

    it('says that more components the org did not list may refer to an answer where the reading is not whole', async () => {
      const questions = ['Invoice__c.Amount__c', 'Invoice__c.Legacy_Code__c'];
      dependencies = mockDependencies([...rowsOf(metadata), ...notListedRows()]);
      mock.dependencies = dependencies;
      const dir = workspaceDir();
      const workspace = await openWorkspace({ root: dir, env });
      const report = await workspace.snapshot('prod');
      const before = await Promise.all(questions.map(async (question) => workspace.impact('prod', question)));
      const stored = (sql: string): void => {
        const store = openStore({ path: databaseOf(dir), driver });
        try {
          store.run(sql);
        } finally {
          store.close();
        }
      };
      const ofTypes = (issues: CoverageReport['issues']): unknown[] =>
        issues.filter((issue) => issue.code === 'NOT_LISTED' && issue.details['cutOff'] === true);
      // A version before the reading kept which types it read to the end called a reading whole only where no answer
      // showed a missing row: such a reading is whole for every type.
      stored('UPDATE snapshot_dependency_reading SET scope = NULL');
      const older = await workspace.analyse('prod');
      expect(older.crossCheck?.comparison?.notListed).toEqual(report.crossCheck?.comparison?.notListed);
      expect(ofTypes(older.issues)).toEqual([]);
      // A reading that is not whole, and says of no type that it is, does not show that Salesforce reports no more
      // such templates. That is one more warning, of the type, which every answer of what refers to a component says.
      stored(`UPDATE snapshot_dependency_reading SET state = 'partial'`);
      const partial = await workspace.analyse('prod');
      expect(partial.crossCheck?.comparison?.notListed).toEqual([
        { type: 'EmailTemplate', components: 3, rows: 3, whole: false },
      ]);
      expect((await workspace.list('prod', 'EmailTemplate')).mayLack.notListed).toBe(3);
      expect(ofTypes(partial.issues)).toEqual([
        {
          stage: 'analysis',
          severity: 'warning',
          code: 'NOT_LISTED',
          message:
            'The org did not list 3 components of the type EmailTemplate that Salesforce reports references of, and the reading of the Dependency API does not show that it read every row of such components. More of them may refer to a component of the snapshot.',
          component: null,
          details: { type: 'EmailTemplate', components: 3, rows: 3, cutOff: true, origin: 'dependency-api' },
        },
      ]);
      const [answer, other] = await Promise.all(questions.map(async (question) => workspace.impact('prod', question)));
      expect(answer).toMatchObject({
        complete: false,
        mayMiss: true,
        notCovered: { notListed: [GLOW, LAMP, RECEIPT], notListedCutOff: ['EmailTemplate'] },
      });
      // An answer that names no such template is not complete either, and may miss no more of what it covers.
      expect(other).toMatchObject({
        complete: false,
        mayMiss: before[1]?.mayMiss,
        notCovered: {
          notListed: [],
          notListedCutOff: ['EmailTemplate'],
          analysisWarnings: before[1]?.notCovered.analysisWarnings,
        },
      });
      const outgoing = await workspace.impact('prod', questions[0] ?? '', { outgoing: true });
      expect(outgoing.notCovered).toMatchObject({ notListed: [], notListedCutOff: [] });
    });

    // A version before decision record 0226 counted a row from a component the org did not list in `rowsNotMatched`
    // alone, and stored neither list. Its comparison is shown with them empty.
    it('shows a comparison an earlier version stored without the components the org did not list, with none', async () => {
      dependencies = mockDependencies([...rowsOf(metadata), ...notListedRows()]);
      mock.dependencies = dependencies;
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.fromNotListed).toHaveLength(3);
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(
          `UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.notListed', '$.fromNotListed')`,
        );
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual({
        ...report.crossCheck,
        comparison: { ...comparison, notListed: [], fromNotListed: [] },
      });
      expect((await workspace.list('prod', 'EmailTemplate')).mayLack.notListed).toBe(0);
      // A list that is not one is not shown, of either.
      for (const field of ['notListed', 'fromNotListed']) {
        const broken = openStore({ path: databaseOf(dir), driver });
        try {
          broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.${field}', 1)`);
        } finally {
          broken.close();
        }
        expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
        const mended = openStore({ path: databaseOf(dir), driver });
        try {
          mended.run(`UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.${field}')`);
        } finally {
          mended.close();
        }
      }
    });

    it('finds a pair that is taken out of a flow on purpose, and calls the analysis incomplete', async () => {
      // The org hands out the flow with an assignment to another field. Its Dependency API still reports the field
      // the flow of the project writes, from the one version of the flow.
      const copy = join(copies.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      const file = join(copy, FLOW_FILE);
      const flow = readFileSync(file, 'utf8');
      expect(flow.split('Legacy_Code__c')).toHaveLength(2);
      writeFileSync(file, flow.replace('$Record.Legacy_Code__c', '$Record.Description'));
      metadata = await metadataFromSource(copy);
      mock.metadata = metadata;
      dependencies = mockDependencies(rowsOf(metadata));
      mock.dependencies = dependencies;

      const dir = workspaceDir();
      const workspace = await openWorkspace({ root: dir, env });
      const report = await workspace.snapshot('prod');
      expect(report.snapshot.status).toBe('complete');
      expect(ofReading(report)).toEqual([]);
      expect(report.analysis?.complete).toBe(false);
      expect(report.crossCheck?.comparison).toMatchObject({
        rowsOtherVersion: 0,
        missed: [{ from: FLOW, to: TAKEN_FROM_FLOW }],
        onlyOrgLens: ONLY_ORGLENS,
      });
      expect(besidesKnownGap(report.issues.filter((issue) => issue.stage === 'analysis'))).toEqual([
        {
          stage: 'analysis',
          severity: 'error',
          code: 'REFERENCE_MISSED',
          message: `Salesforce reports that ${FLOW} refers to ${TAKEN_FROM_FLOW}, and the analysis found no such reference.`,
          component: FLOW,
          details: { from: FLOW, to: TAKEN_FROM_FLOW, origin: 'dependency-api' },
        },
      ]);
      // An answer about the field says that it can miss something, and does not show the flow as found.
      const answer = await workspace.impact('prod', 'Invoice__c.Legacy_Code__c');
      expect(answer.mayMiss).toBe(true);
      expect(answer.results.map((result) => result.key)).not.toContain(FLOW);
    });

    it('compares the rows of the version of a flow the snapshot holds, and counts those of a newer one', async () => {
      const { activeId, ofActive, ofDraft } = await orgWithDraft();
      expect(activeId).not.toBe(metadata.idOf('Flow', FLOW_WITH_DRAFT));
      expect(ofActive.length).toBeGreaterThan(5);
      const pairs = keyedPairs();
      const dir = workspaceDir();
      const workspace = await openWorkspace({ root: dir, env });
      const report = await workspace.snapshot('prod');

      // The snapshot holds the active version, which the answer key describes.
      expect(report.snapshot.status).toBe('complete');
      expect(ofReading(report)).toEqual(['info FLOW_NEWER_VERSION']);
      expect(report.analysis?.complete).toBe(true);
      expect(report.crossCheck).toMatchObject({
        state: 'whole',
        requests: QUERIES_FOR_VERSIONS + QUERIES_FOR_ROWS,
        rows: pairs.length + BESIDES_THE_KEY + ofDraft.length,
        queriesNotProven: 0,
        comparison: {
          rows: pairs.length + BESIDES_THE_KEY + ofDraft.length,
          rowsNotAnalysed: 0,
          rowsNotMatched: 0,
          rowsNotHeld: 0,
          // The rows of the draft, also the one to the field only the draft reads, which is no error.
          rowsOtherVersion: ofDraft.length,
          // The rows of the active version are compared in the place of those the project has.
          rowsCompared: pairs.length + BESIDES_THE_KEY,
          missed: [],
          onlyOrgLens: ONLY_ORGLENS,
        },
      });
      // The ids are kept with the snapshot, so that an analysis compares again without the org.
      expect(count(dir, 'SELECT count(*) AS n FROM snapshot_flow_version')).toBe(metadata.flowDefinitionRows().length);
      const again = await (await openWorkspace({ root: dir, env })).analyse('prod');
      expect(again.crossCheck).toEqual(report.crossCheck);

      // Asked in parts, the rows of the active version are asked for by the id the org named for it. The org cuts an
      // answer off at 20 rows, and the reader is given twice that: it takes an answer of half its limit as near it.
      dependencies.limit = 20;
      const parts = await snap(workspaceDir(), { tuning: { dependencies: { rowsPerQuery: 40 } } });
      expect(parts.crossCheck).toMatchObject({ state: 'whole', rows: pairs.length + BESIDES_THE_KEY + ofDraft.length });
      expect(parts.crossCheck?.comparison).toEqual(report.crossCheck?.comparison);
      expect(
        dependencies.queries.some((soql) => soql.includes('MetadataComponentId IN (') && soql.includes(activeId)),
      ).toBe(true);
    });

    it('says when the org does not name the versions of its flows, and compares what the listed ids allow', async () => {
      const { ofActive, ofDraft } = await orgWithDraft();
      dependencies.refuse = (soql) => (soql.includes(` FROM ${FLOW_VERSION_OBJECT}`) ? 'INVALID_TYPE' : undefined);
      const report = await snap(workspaceDir());
      expect(report.snapshot.status).toBe('complete');
      expect(report.issues.filter((issue) => issue.code === 'FLOW_VERSIONS_NOT_READ')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'FLOW_VERSIONS_NOT_READ',
          message:
            'The org did not name the versions of its flows (INVALID_TYPE). A row of the Dependency API from the active version of a flow that has a newer version is not compared: the org does not list the id of that version.',
          component: null,
          details: {
            code: 'INVALID_TYPE',
            state: 'none',
            flows: 0,
            notNamed: metadata.flowDefinitionRows().length,
            // The org is not asked for every version where it named no flow.
            versionsCode: null,
            versionsState: 'none',
            requests: 1,
          },
        },
      ]);
      // The rows of the active version carry an id the org did not list. The rows of the draft carry the listed
      // one, and the snapshot holds the active version: neither is compared, and nothing is missed.
      // The query for the versions, which the org refused, counts as one request.
      expect(report.crossCheck).toMatchObject({
        state: 'whole',
        requests: 1 + QUERIES_FOR_ROWS,
        comparison: { rowsNotMatched: ofActive.length, rowsOtherVersion: ofDraft.length, missed: [] },
      });
      const only = report.crossCheck?.comparison?.onlyOrgLens ?? [];
      expect(only.length).toBeGreaterThan(ONLY_ORGLENS.length);
      expect(only.filter((pair) => pair.from !== `Flow:${FLOW_WITH_DRAFT.toLowerCase()}`)).toEqual(ONLY_ORGLENS);
      expect(report.analysis?.complete).toBe(true);

      // An org that holds no newer version of a flow has its rows compared by the listed ids all the same.
      metadata = await metadataFromSource(WHOLE);
      mock.metadata = metadata;
      dependencies = mockDependencies(rowsOf(metadata));
      dependencies.refuse = (soql) => (soql.includes(` FROM ${FLOW_VERSION_OBJECT}`) ? 'INVALID_TYPE' : undefined);
      mock.dependencies = dependencies;
      const plain = await snap(workspaceDir());
      expect(ofReading(plain)).toEqual(['warning FLOW_VERSIONS_NOT_READ']);
      expect(plain.crossCheck?.comparison).toMatchObject({
        rowsNotMatched: 0,
        rowsOtherVersion: 0,
        missed: [],
        onlyOrgLens: ONLY_ORGLENS,
      });
    });

    it('says when a whole answer leaves out a flow the org listed, and compares the rows of the others', async () => {
      const { ofActive, ofDraft } = await orgWithDraft();
      const others = metadata.flowDefinitionRows().filter((one) => one['DeveloperName'] !== FLOW_WITH_DRAFT);
      dependencies.flowDefinitions = others;
      const report = await snap(workspaceDir());
      expect(report.issues.filter((issue) => issue.code === 'FLOW_VERSIONS_NOT_READ')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'FLOW_VERSIONS_NOT_READ',
          message:
            'The org did not name the versions of 1 flow it listed. A row of the Dependency API from the active version of a flow that has a newer version is not compared: the org does not list the id of that version.',
          component: null,
          details: {
            code: null,
            state: 'whole',
            flows: others.length,
            notNamed: 1,
            versionsCode: null,
            versionsState: 'whole',
            requests: 2,
          },
        },
      ]);
      expect(report.crossCheck?.comparison).toMatchObject({
        rowsNotMatched: ofActive.length,
        rowsOtherVersion: ofDraft.length,
        missed: [],
      });
    });

    it('says when the answer of the versions breaks off, and compares by what it named', async () => {
      const { ofDraft } = await orgWithDraft();
      // The first page names the flow with the draft and one more. The org does not answer the second.
      const rows = metadata.flowDefinitionRows();
      const first = [
        ...rows.filter((one) => one['DeveloperName'] === FLOW_WITH_DRAFT),
        ...rows.filter((one) => one['DeveloperName'] !== FLOW_WITH_DRAFT).slice(0, 1),
      ];
      const next = '/services/data/v66.0/tooling/query/01gxx0000000001-2000';
      mock.intercept = (request) => {
        if (request.path.endsWith('/tooling/query') && (request.query.get('q') ?? '').includes(FLOW_VERSION_OBJECT)) {
          const records = first.map((one) => ({ attributes: { type: FLOW_VERSION_OBJECT }, ...one }));
          return { status: 200, body: JSON.stringify({ done: false, nextRecordsUrl: next, records }) };
        }
        if (request.path === next) {
          return { status: 400, body: JSON.stringify([{ message: 'Not now.', errorCode: 'QUERY_TIMEOUT' }]) };
        }
        return undefined;
      };
      const report = await snap(workspaceDir());
      expect(report.issues.filter((issue) => issue.code === 'FLOW_VERSIONS_NOT_READ')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'FLOW_VERSIONS_NOT_READ',
          message:
            'The org did not name the versions of all of its flows (QUERY_TIMEOUT). A row of the Dependency API from the active version of a flow that has a newer version is not compared: the org does not list the id of that version.',
          component: null,
          details: {
            code: 'QUERY_TIMEOUT',
            state: 'partial',
            flows: 2,
            notNamed: rows.length - 2,
            versionsCode: null,
            versionsState: 'whole',
            requests: 3,
          },
        },
      ]);
      // The flow with the draft was named: the rows of its active version are compared all the same.
      // The two pages of the versions, the query for every version, and the queries for rows.
      const ofRows = dependencies.queries.filter((soql) => soql.includes(` FROM ${DEPENDENCY_OBJECT}`)).length;
      expect(ofRows).toBe(QUERIES_FOR_ROWS);
      expect(report.crossCheck).toMatchObject({
        state: 'whole',
        requests: 3 + QUERIES_FOR_ROWS,
        comparison: { rowsNotMatched: 0, rowsOtherVersion: ofDraft.length, missed: [] },
      });

      // The answer of every version breaks off as well, after its first page: the warning says both.
      const named = report.issues.find((issue) => issue.code === 'FLOW_VERSIONS_NOT_READ')?.message ?? '';
      const versionsNext = '/services/data/v66.0/tooling/query/01gxx0000000002-2000';
      const ofDefinitions = mock.intercept;
      mock.intercept = (request) => {
        const query = request.query.get('q') ?? '';
        if (request.path.endsWith('/tooling/query') && query.endsWith(` FROM ${EVERY_VERSION_OBJECT}`)) {
          const records = metadata
            .flowRows()
            .slice(0, 1)
            .map((one) => ({ attributes: { type: EVERY_VERSION_OBJECT }, ...one }));
          return { status: 200, body: JSON.stringify({ done: false, nextRecordsUrl: versionsNext, records }) };
        }
        if (request.path === versionsNext) {
          return { status: 400, body: JSON.stringify([{ message: 'Not now.', errorCode: 'QUERY_TIMEOUT' }]) };
        }
        return ofDefinitions(request);
      };
      const both = await snap(workspaceDir());
      expect(both.issues.filter((issue) => issue.code === 'FLOW_VERSIONS_NOT_READ')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'FLOW_VERSIONS_NOT_READ',
          message: `${named} The org did not name all the other versions of its flows (QUERY_TIMEOUT). A row of the Dependency API from a version that is neither active nor the latest names a component the org did not list, and a query of the rows of flows that is near the limit of rows can be taken as cut off.`,
          component: null,
          details: {
            code: 'QUERY_TIMEOUT',
            state: 'partial',
            flows: 2,
            notNamed: rows.length - 2,
            versionsCode: 'QUERY_TIMEOUT',
            versionsState: 'partial',
            requests: 4,
          },
        },
      ]);
      expect(named).toMatch(/^The org did not name the versions of all of its flows \(QUERY_TIMEOUT\)\. /);
    });

    /**
     * The limit of the test below, which takes four snapshots and an analysis: 5 to 10 seconds on the Linux and macOS
     * runners of CI and up to 17.5 on a Windows runner, and 20.5 on a macOS runner of pull request 243, where the limit
     * of 20 seconds of every test stopped it.
     */
    const VERSIONS_LIMIT_MS = 60_000;

    it(
      'counts the rows of a version a deploy left behind as of another version, also when it asks in parts',
      async () => {
        // The flow is active in its latest version, and the org keeps the version before it, with its rows: a deploy
        // makes a new version and leaves the old one (run 29 of "Live org", decision record 0078).
        metadata = await metadataFromSource(WHOLE);
        const file = readFileSync(join(WHOLE, DRAFTED_FILE), 'utf8');
        metadata.flowVersions.set(FLOW_WITH_DRAFT, {
          latest: 2,
          older: new Map([[1, file.replace('<status>Active</status>', '<status>Obsolete</status>')]]),
        });
        mock.metadata = metadata;
        const oldId = metadata.versionIdOf(FLOW_WITH_DRAFT, 1) ?? '';
        const ofOld = rowsOf(metadata)
          .filter((row) => row['MetadataComponentType'] === 'Flow' && row['MetadataComponentName'] === FLOW_WITH_DRAFT)
          .map((row) => ({ ...row, MetadataComponentId: oldId }));
        expect(ofOld.length).toBeGreaterThan(5);
        // The rows of the old version come first, so that an answer that is cut off holds them.
        const withOld = (): void => {
          dependencies = mockDependencies([...ofOld, ...rowsOf(metadata)]);
          mock.dependencies = dependencies;
        };
        withOld();
        const dir = workspaceDir();
        const report = await snap(dir);
        expect(ofReading(report)).toEqual([]);
        expect(report.crossCheck).toMatchObject({
          state: 'whole',
          requests: QUERIES_FOR_VERSIONS + QUERIES_FOR_ROWS,
          comparison: { rowsNotMatched: 0, rowsOtherVersion: ofOld.length, missed: [], onlyOrgLens: ONLY_ORGLENS },
        });
        // The id is kept with the snapshot, so that an analysis compares again without the org.
        expect(count(dir, 'SELECT count(*) AS n FROM snapshot_flow_other_version')).toBe(1);
        const again = await (await openWorkspace({ root: dir, env })).analyse('prod');
        expect(again.crossCheck).toEqual(report.crossCheck);

        // Asked in parts, the rows of the old version are asked for by its id, and the reading is whole.
        const parts = { tuning: { dependencies: { rowsPerQuery: 40 } } };
        dependencies.limit = 20;
        const inParts = await snap(workspaceDir(), parts);
        expect(inParts.crossCheck).toMatchObject({ state: 'whole', queriesCutOff: 0, rows: report.crossCheck?.rows });
        expect(inParts.crossCheck?.comparison).toEqual(report.crossCheck?.comparison);
        expect(
          dependencies.queries.some((soql) => soql.includes('MetadataComponentId IN (') && soql.includes(oldId)),
        ).toBe(true);

        // An org that refuses the query of every version: the rows of the old version name a component it did not
        // list, and a part that is near the limit and holds them is taken as cut off, as in run 29.
        withOld();
        dependencies.refuse = (soql) => (soql.endsWith(` FROM ${EVERY_VERSION_OBJECT}`) ? 'INVALID_TYPE' : undefined);
        const refused = await snap(workspaceDir());
        expect(refused.issues.filter((issue) => issue.code === 'FLOW_VERSIONS_NOT_READ')).toEqual([
          {
            stage: 'read',
            severity: 'warning',
            code: 'FLOW_VERSIONS_NOT_READ',
            message:
              'The org did not name the other versions of its flows (INVALID_TYPE). A row of the Dependency API from a version that is neither active nor the latest names a component the org did not list, and a query of the rows of flows that is near the limit of rows can be taken as cut off.',
            component: null,
            details: {
              code: null,
              state: 'whole',
              flows: metadata.flowDefinitionRows().length,
              notNamed: 0,
              versionsCode: 'INVALID_TYPE',
              versionsState: 'none',
              requests: 2,
            },
          },
        ]);
        expect(refused.crossCheck).toMatchObject({
          state: 'whole',
          comparison: { rowsNotMatched: ofOld.length, rowsOtherVersion: 0, missed: [] },
        });
        dependencies.limit = 20;
        const refusedInParts = await snap(workspaceDir(), parts);
        expect(refusedInParts.crossCheck?.state).toBe('partial');
        expect(refusedInParts.crossCheck?.queriesCutOff).toBeGreaterThan(0);
      },
      VERSIONS_LIMIT_MS,
    );

    it('takes a flow under the name the org listed it with, where FlowDefinition writes it with a prefix', async () => {
      await orgWithDraft();
      const plain = await snap(workspaceDir());
      // The org gives the prefix of a package in a field of its own, and a listing need not write it.
      dependencies.flowDefinitions = metadata.flowDefinitionRows().map((one) => ({ ...one, NamespacePrefix: 'acme' }));
      const prefixed = await snap(workspaceDir());
      expect(ofReading(prefixed)).toEqual(['info FLOW_NEWER_VERSION']);
      expect(prefixed.crossCheck?.comparison).toMatchObject({ rowsNotHeld: 0, rowsNotMatched: 0, missed: [] });
      expect(prefixed.crossCheck?.comparison).toEqual(plain.crossCheck?.comparison);
    });

    // What a version before decision record 0067 stored, without the number of rows of another version, and one
    // before decision record 0100, which did not compare the rows of classes, components and pages.
    it.each([
      ['the rows of another version', 'rowsOtherVersion'],
      ['the pairs it does not read', 'notRead'],
    ])('shows a comparison an earlier version stored without %s as one it cannot read', async (_, field) => {
      const dir = workspaceDir();
      const report = await snap(dir);
      expect(report.crossCheck?.comparison).toMatchObject({ rowsOtherVersion: 0, missed: [] });
      expect(report.crossCheck?.comparison).toHaveProperty(field);
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(`UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.${field}')`);
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
      // `analyse` compares again from the rows the snapshot holds, and the comparison is back.
      expect((await workspace.analyse('prod')).crossCheck).toEqual(report.crossCheck);
    });

    // A version before decision record 0110 counted a pair to an object without metadata in `missed`, and stored no
    // `noMetadata`. Its comparison is shown as it was, with that list empty, until `analyse` compares again.
    it('shows a comparison an earlier version stored without the pairs to an object without metadata, with none', async () => {
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.noMetadata).toHaveLength(3);
      const earlier = [...comparison.missed, ...comparison.noMetadata].sort((a, b) =>
        a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0,
      );
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(
          `UPDATE snapshot_analysis SET cross_check = json_set(json_remove(cross_check, '$.noMetadata'), '$.missed', json(?))`,
          JSON.stringify(earlier),
        );
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual({
        ...report.crossCheck,
        comparison: { ...comparison, missed: earlier, noMetadata: [] },
      });
      // `analyse` compares again, and the pairs are counted apart.
      expect((await workspace.analyse('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.noMetadata', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    // A version before decision record 0159 counted a pair from a flow to the object of a lookup field it names in
    // `missed`, and stored no `throughLookup`. Its comparison is shown as it was, with that list empty, until `analyse`
    // compares again.
    it('shows a comparison an earlier version stored without the pairs through a lookup field, with none', async () => {
      // The flow of the gate names the lookup field of the line to its invoice, and no field of the invoice. The mock
      // org reports the pair here, as the large org did for such flows.
      dependencies.rows.push(dependencyRow(metadata, ['Flow', 'Invoice_Line_Orphan'], ['CustomObject', 'Invoice__c']));
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.throughLookup).toEqual([{ from: 'Flow:invoice_line_orphan', to: 'CustomObject:invoice__c' }]);
      expect(comparison.missed).toEqual([]);
      const earlier = [...comparison.missed, ...comparison.throughLookup];
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(
          `UPDATE snapshot_analysis SET cross_check = json_set(json_remove(cross_check, '$.throughLookup'), '$.missed', json(?))`,
          JSON.stringify(earlier),
        );
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual({
        ...report.crossCheck,
        comparison: { ...comparison, missed: earlier, throughLookup: [] },
      });
      // `analyse` compares again, and the pair is counted apart.
      expect((await workspace.analyse('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.throughLookup', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    // A version before decision record 0160 did not read applications, counted a pair from an object to the page an
    // application assigns to it in `missed`, and stored no `byApplication`. Its comparison is shown as it was, with that
    // list empty, until `analyse` compares again.
    it('shows a comparison an earlier version stored without the pages an application assigns, with none', async () => {
      // The application of the fixture project assigns the page of invoices to them, and the object does not name it.
      dependencies.rows.push(
        dependencyRow(metadata, ['CustomObject', 'Invoice__c'], ['FlexiPage', 'Invoice_Record_Page']),
      );
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.byApplication).toEqual([
        { from: 'CustomObject:invoice__c', to: 'FlexiPage:invoice_record_page' },
      ]);
      expect(comparison.missed).toEqual([]);
      const earlier = [...comparison.missed, ...comparison.byApplication];
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(
          `UPDATE snapshot_analysis SET cross_check = json_set(json_remove(cross_check, '$.byApplication'), '$.missed', json(?))`,
          JSON.stringify(earlier),
        );
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual({
        ...report.crossCheck,
        comparison: { ...comparison, missed: earlier, byApplication: [] },
      });
      // `analyse` compares again, and the pair is counted apart.
      expect((await workspace.analyse('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.byApplication', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    // A version before decision record 0172 counted a pair to a field of the object of an aggregate query, whose name the
    // query reads through a relationship, in `missed`, and stored no `ofAggregate`. Its comparison is shown as it was,
    // with that list empty, until `analyse` compares again.
    it('shows a comparison an earlier version stored without the fields of the object of an aggregate query, with none', async () => {
      // The mock org reports the status of the line for `InvoiceLineTally`, as the test org did in run 58.
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.ofAggregate).toEqual([
        { from: 'ApexClass:invoicelinetally', to: 'CustomField:invoice_line__c.status__c' },
      ]);
      expect(comparison.missed).toEqual([]);
      const earlier = [...comparison.missed, ...comparison.ofAggregate];
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(
          `UPDATE snapshot_analysis SET cross_check = json_set(json_remove(cross_check, '$.ofAggregate'), '$.missed', json(?))`,
          JSON.stringify(earlier),
        );
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual({
        ...report.crossCheck,
        comparison: { ...comparison, missed: earlier, ofAggregate: [] },
      });
      // `analyse` compares again, and the pair is counted apart.
      expect((await workspace.analyse('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.ofAggregate', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    // A version before decision record 0183 counted a pair to an object behind a relationship that was not followed in
    // `missed`, and stored no `notFollowed`. Its comparison is shown with that list empty.
    it('shows a comparison an earlier version stored without the objects behind a relationship not followed, with none', async () => {
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      // The fixture project goes through no relationship whose end is not known.
      expect(comparison.notFollowed).toEqual([]);
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(`UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.notFollowed')`);
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.notFollowed', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    it('finds the class of an Apex action that Salesforce names by its id (decision record 0202)', async () => {
      // The org hands out the flow with the name Salesforce writes where it gives no name of the class of an action:
      // the first 15 characters of the id it lists the class with, and `NotFound`. Its Dependency API reports the pair
      // to the class, as for the project.
      const handOut = async (id: string): Promise<CoverageReport> => {
        const copy = join(copies.next(), 'force-app');
        cpSync(WHOLE, copy, { recursive: true });
        const file = join(copy, ACTION_FLOW_FILE);
        const text = readFileSync(file, 'utf8');
        expect(text.split(ACTION_NAME)).toHaveLength(2);
        writeFileSync(file, text.replace(ACTION_NAME, '<actionName>01pxx0000000998NotFound</actionName>'));
        metadata = await metadataFromSource(copy);
        metadata.ids.set('ApexClass:RecordObjectAction', id);
        mock.metadata = metadata;
        dependencies = mockDependencies(rowsOf(metadata));
        mock.dependencies = dependencies;
        return snap(workspaceDir());
      };
      const pair = { from: 'Flow:invoice_object_name', to: 'ApexClass:recordobjectaction' };
      const report = await handOut('01pxx0000000998AAA');
      expect(report.crossCheck?.comparison?.missed).toEqual([]);
      expect(report.analysis?.complete).toBe(true);
      expect(ofAnalysis(report)).toEqual([]);
      // Where the org lists the class with another id, the name is that of no class, and the pair is missed.
      const other = await handOut('01pxx0000000997AAA');
      expect(other.crossCheck?.comparison?.missed).toEqual([pair]);
      expect(other.analysis?.complete).toBe(false);
      expect(ofAnalysis(other)).toEqual(['warning NAME_NOT_READ', 'error REFERENCE_MISSED']);
    });

    // Decision record 0193: Salesforce reports, from a flow that refers to a lookup field of several objects, one of
    // those objects, which no file of the flow names.
    it('counts apart a pair from a flow to an object that a lookup field of several objects it refers to can lead to', async () => {
      // The flow of the gate names the lookup field of the line to its invoice. Here the org describes the field with a
      // second object, which no file of the flow names, and reports the pair to it.
      const line = metadata.descriptions.get('Invoice_Line__c');
      if (line === undefined) throw new Error('The mock org describes no line.');
      const fields = line['fields'] as Record<string, unknown>[];
      metadata.descriptions.set('Invoice_Line__c', {
        ...line,
        fields: fields.map((field) =>
          field['name'] === 'Invoice__c' ? { ...field, referenceTo: ['Invoice__c', 'Tax_Code__c'] } : field,
        ),
      });
      dependencies.rows.push(dependencyRow(metadata, ['Flow', 'Invoice_Line_Orphan'], ['CustomObject', 'Tax_Code__c']));
      const report = await snap(workspaceDir());
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.polymorphic).toEqual([{ from: 'Flow:invoice_line_orphan', to: 'CustomObject:tax_code__c' }]);
      expect(comparison.missed).toEqual([]);
      expect(report.analysis?.complete).toBe(true);
    });

    // Decision record 0207: a flow that reads the instance of an approval by the record it is of refers to the lookup
    // `TargetObjectId`, which only a description of `ProcessInstance` says leads to several objects. The org hands out
    // no file of the object, so the snapshot asks it to describe it because the flow reads it.
    it('counts apart a pair from a flow through a lookup of several objects of an object the snapshot holds no file of', async () => {
      const copy = join(copies.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      writeFileSync(
        join(copy, 'main/default/flows/Lantern_Approval.flow-meta.xml'),
        flowThatReads(['ProcessInstance']),
      );
      metadata = await metadataFromSource(copy);
      mock.metadata = metadata;
      dependencies = mockDependencies(rowsOf(metadata));
      dependencies.rows.push(dependencyRow(metadata, ['Flow', 'Lantern_Approval'], ['CustomObject', 'Tax_Code__c']));
      mock.dependencies = dependencies;
      const pair = { from: 'Flow:lantern_approval', to: 'CustomObject:tax_code__c' };
      // Where the org neither lists nor describes the object, it is not asked for, and the pair is missed. An object it
      // lists and does not describe is held in `org-descriptions.test.ts`.
      const missed = await snap(workspaceDir());
      expect(missed.crossCheck?.comparison?.missed).toContainEqual(pair);
      expect(missed.crossCheck?.comparison?.polymorphic).toEqual([]);

      metadata.descriptions.set('ProcessInstance', { ...PROCESS_INSTANCE });
      const report = await snap(workspaceDir());
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.polymorphic).toEqual([pair]);
      expect(comparison.missed).not.toContainEqual(pair);
    });

    // A version before decision record 0193 counted a pair to an object a lookup of several objects leads to, and one to
    // the record page of a knowledge article type, in `missed`, and stored neither list. Its comparison is shown with
    // them empty.
    it('shows a comparison an earlier version stored without the pairs no file names, with none', async () => {
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.polymorphic).toEqual([]);
      expect(comparison.recordPage).toEqual([]);
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(
          `UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.polymorphic', '$.recordPage')`,
        );
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown, of either.
      for (const field of ['polymorphic', 'recordPage']) {
        const broken = openStore({ path: databaseOf(dir), driver });
        try {
          broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.${field}', 1)`);
        } finally {
          broken.close();
        }
        expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
        await workspace.analyse('prod');
      }
    });

    // A version before decision record 0198 counted a pair from an email template through a Visualforce component it
    // holds in `missed`, and stored no `throughComponent`. Its comparison is shown with that list empty.
    it('shows a comparison an earlier version stored without the pairs through a component, with none', async () => {
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.throughComponent).toEqual([]);
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(`UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.throughComponent')`);
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.throughComponent', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    // A version before decision record 0199 counted a pair from an Aura component through the components it holds in
    // `missed`, and stored no `throughBundle`. Its comparison is shown with that list empty.
    it('shows a comparison an earlier version stored without the pairs through the components of an Aura component, with none', async () => {
      const dir = workspaceDir();
      const report = await snap(dir);
      const comparison = report.crossCheck?.comparison;
      if (comparison === null || comparison === undefined) throw new Error('The snapshot has no comparison.');
      expect(comparison.throughBundle).toEqual([]);
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        store.run(`UPDATE snapshot_analysis SET cross_check = json_remove(cross_check, '$.throughBundle')`);
      } finally {
        store.close();
      }
      const workspace = await openWorkspace({ root: dir, env });
      expect((await workspace.coverage('prod')).crossCheck).toEqual(report.crossCheck);
      // A list that is not one is not shown.
      const broken = openStore({ path: databaseOf(dir), driver });
      try {
        broken.run(`UPDATE snapshot_analysis SET cross_check = json_set(cross_check, '$.throughBundle', 1)`);
      } finally {
        broken.close();
      }
      expect((await workspace.coverage('prod')).crossCheck).toEqual({ ...report.crossCheck, comparison: null });
    });

    it('takes the snapshot of an org without the Dependency API all the same, and says that nothing was compared', async () => {
      mock.dependencies = null;
      const dir = workspaceDir();
      const report = await snap(dir);
      expect(report.snapshot.status).toBe('complete');
      expect(report.analysis?.complete).toBe(true);
      expect(besidesKnownGap(besidesAccess(report.issues))).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'CROSS_CHECK_NOT_READ',
          message:
            'The Dependency API of the org gave no answer (INVALID_TYPE). What the analysis of this snapshot finds is not held against what Salesforce knows.',
          component: null,
          // The org refused the query for the versions of its flows, then three queries for rows in a row from the
          // start, and was asked no further. That the versions were not named is not said as well.
          details: { code: 'INVALID_TYPE', requests: 4 },
        },
      ]);
      expect(report.crossCheck).toEqual({
        state: 'none',
        readAt: expect.stringMatching(UTC) as string,
        requests: 4,
        rows: 0,
        queriesCutOff: 0,
        queriesFailed: expect.any(Number) as number,
        queriesNotProven: 0,
        code: 'INVALID_TYPE',
        comparison: null,
      });
      // The analysis of such a snapshot is made again without a comparison as well.
      const again = await (await openWorkspace({ root: dir, env })).analyse('prod');
      expect(again.crossCheck).toEqual(report.crossCheck);
      expect(again.analysis?.complete).toBe(true);
    });

    it('takes the snapshot when the org stops answering the Dependency API, and when it loses the session there', async () => {
      // No answer to any query of the Tooling API.
      mock.intercept = (request) =>
        request.path.includes('/tooling/query') ? { status: 200, body: '{"records": [', halfway: 'stall' } : undefined;
      const stalled = await snap(workspaceDir(), {
        tuning: { dependencies: { requestMs: 150, repeats: 1, repeatAfterMs: 5 } },
      });
      expect(stalled.snapshot.status).toBe('complete');
      expect(ofReading(stalled).sort()).toEqual(['info CROSS_CHECK_READ_AGAIN', 'warning CROSS_CHECK_NOT_READ']);
      // The query for the versions of the flows and three queries for rows in a row got no answer in time, each
      // asked once, and again after the descriptions (decision record 0212).
      expect(stalled.crossCheck).toMatchObject({ state: 'none', code: 'TIMEOUT', requests: 8, comparison: null });
      expect(stalled.issues.find((issue) => issue.code === 'CROSS_CHECK_READ_AGAIN')).toMatchObject({
        message:
          'The reading of the Dependency API stopped where the org did not answer in time (TIMEOUT), and was read again after the descriptions, and stopped again (TIMEOUT). The snapshot holds the second reading, of 0 rows.',
        details: {
          code: 'TIMEOUT',
          kept: 'second',
          first: { requests: 4, rows: 0 },
          second: { requests: 4, rows: 0, stopped: 'unreachable', code: 'TIMEOUT' },
        },
      });

      // The session ends between the retrieve and the query, and nothing renews it.
      mock.intercept = (request) =>
        request.path.includes('/tooling/query')
          ? {
              status: 401,
              body: JSON.stringify([{ message: 'Session expired or invalid', errorCode: 'INVALID_SESSION_ID' }]),
            }
          : undefined;
      const expired = await snap(workspaceDir());
      expect(expired.snapshot.status).toBe('complete');
      expect(expired.crossCheck).toMatchObject({ state: 'none', code: 'INVALID_SESSION_ID', comparison: null });
      // A session the org does not accept holds for a reading after the descriptions as well: it is not read again.
      expect(ofReading(expired)).toEqual(['warning CROSS_CHECK_NOT_READ']);
    });

    it('reads the Dependency API again after the descriptions where the org could not be reached, and keeps the second reading', async () => {
      // As a snapshot of a large org showed: the network failed for a minute while the rows were read, and the
      // reading stopped at the query it was asking (decision record 0212).
      const plain = await snap(workspaceDir());
      mock.requests.length = 0;
      const DESCRIBE = /\/sobjects\/[^/]+\/describe$/;
      const ofRows = (request: { path: string; query: URLSearchParams }): string | null => {
        const soql = request.query.get('q') ?? '';
        return request.path.endsWith('/tooling/query') && soql.includes(` FROM ${DEPENDENCY_OBJECT}`) ? soql : null;
      };
      let describing = false;
      let cutAt: string | null = null;
      mock.intercept = (request) => {
        if (DESCRIBE.test(request.path)) describing = true;
        const soql = ofRows(request);
        // The first query for the rows of one type, and every repetition of it, before the descriptions.
        if (describing || !soql?.includes(' WHERE ')) return undefined;
        cutAt ??= soql;
        return soql === cutAt ? { status: 200, body: '{"records": [', halfway: 'cut' } : undefined;
      };
      const events: SnapshotProgress[] = [];
      const report = await snap(workspaceDir(), {
        tuning: { dependencies: { repeatAfterMs: 1 } },
        onProgress: (event) => events.push(event),
      });

      expect(report.snapshot.status).toBe('complete');
      expect(report.analysis?.complete).toBe(true);
      // The first reading: the versions of the flows, the query for every row and the cut query three times. The
      // second: every query.
      const first = QUERIES_FOR_VERSIONS + 1 + 3;
      const second = QUERIES_FOR_VERSIONS + QUERIES_FOR_ROWS;
      expect(report.crossCheck).toEqual({
        ...plain.crossCheck,
        readAt: expect.stringMatching(UTC) as string,
        requests: first + second,
      });
      expect(ofReading(report)).toEqual(ofReading(plain).concat('info CROSS_CHECK_READ_AGAIN').sort());
      const note = report.issues.find((issue) => issue.code === 'CROSS_CHECK_READ_AGAIN');
      const code = note?.details['code'] as string;
      // A connection that is cut.
      expect(code).toBe('UND_ERR_SOCKET');
      expect(note).toMatchObject({
        stage: 'read',
        severity: 'info',
        message: `The reading of the Dependency API stopped where the org could not be reached (${code}), and was read again after the descriptions. The snapshot holds the second reading, of ${String(plain.crossCheck?.rows)} rows.`,
        details: {
          kept: 'second',
          first: { requests: first },
          second: { requests: second, rows: plain.crossCheck?.rows, stopped: null, code: null },
        },
      });
      // The descriptions come between the two readings.
      const order = mock.requests.flatMap((request) =>
        DESCRIBE.test(request.path) ? ['describe'] : ofRows(request) === null ? [] : ['rows'],
      );
      const firstDescribe = order.indexOf('describe');
      expect(order.slice(0, firstDescribe)).toEqual(Array.from({ length: 1 + 3 }, () => 'rows'));
      expect(order.slice(order.lastIndexOf('describe') + 1)).toEqual(
        Array.from({ length: QUERIES_FOR_ROWS }, () => 'rows'),
      );
      // The progress says that the reading starts again.
      const again = events.flatMap((event) => (event.step === 'cross-checking' && event.again === true ? [event] : []));
      expect(again[0]).toMatchObject({ requests: 0, rows: 0 });
      expect(again.length).toBeGreaterThan(1);
    });

    it('keeps the first reading of the Dependency API where the second stops as well and holds fewer rows', async () => {
      const DESCRIBE = /\/sobjects\/[^/]+\/describe$/;
      let describing = false;
      let cutAt: string | null = null;
      mock.intercept = (request) => {
        if (DESCRIBE.test(request.path)) describing = true;
        const soql = request.query.get('q') ?? '';
        if (!request.path.endsWith('/tooling/query') || !soql.includes(` FROM ${DEPENDENCY_OBJECT}`)) return undefined;
        // Before the descriptions the first query for the rows of one type is cut, after them the query for every row.
        if (describing) {
          return soql.includes(' WHERE ') ? undefined : { status: 200, body: '{"records": [', halfway: 'cut' };
        }
        if (!soql.includes(' WHERE ')) return undefined;
        cutAt ??= soql;
        return soql === cutAt ? { status: 200, body: '{"records": [', halfway: 'cut' } : undefined;
      };
      const report = await snap(workspaceDir(), { tuning: { dependencies: { repeatAfterMs: 1 } } });

      expect(report.snapshot.status).toBe('complete');
      const first = QUERIES_FOR_VERSIONS + 1 + 3;
      const second = QUERIES_FOR_VERSIONS + 3;
      expect(report.crossCheck).toMatchObject({
        state: 'partial',
        requests: first + second,
        queriesFailed: 1,
      });
      const rows = report.crossCheck?.rows ?? 0;
      expect(rows).toBeGreaterThan(0);
      const partial = report.issues.find((issue) => issue.code === 'CROSS_CHECK_PARTIAL');
      const stop = partial?.details['stopped'] as { code?: unknown; notAsked?: unknown } | undefined;
      const code = String(stop?.code);
      expect(code).toBe('UND_ERR_SOCKET');
      // It stopped at the first type it asks for by name, so it asked for none to the end: those it always asks for and
      // those the first answer showed.
      const notAsked = stop?.notAsked as string[];
      expect(notAsked).toEqual([
        'ApexClass',
        'ApexComponent',
        'ApexPage',
        'ApexTrigger',
        'AuraDefinitionBundle',
        'Billing_Rule__mdt',
        'CustomField',
        'CustomObject',
        'EmailTemplate',
        'FieldSet',
        'FlexiPage',
        'Flow',
        'Layout',
        'LightningComponentBundle',
        'QuickAction',
        'ValidationRule',
        'WebLink',
        'WorkflowFieldUpdate',
        'WorkflowRule',
      ]);
      expect(partial).toMatchObject({
        message: `1 query of the Dependency API was cut off or failed. Rows are missing, or may be. The reading stopped where the org could not be reached (${code}), at the query of the rows from ApexClass, and did not ask the queries after it: the rows of ${String(notAsked.length)} types it asks for by name (${notAsked.join(', ')}) and those of the other types were not asked for to the end. A reference that Salesforce knows and the analysis missed may go unseen.`,
        details: {
          failed: 1,
          rows,
          stopped: { why: 'unreachable', code, query: { from: 'ApexClass', to: null, components: 0 } },
        },
      });
      const note = report.issues.find((issue) => issue.code === 'CROSS_CHECK_READ_AGAIN');
      expect(note?.message).toBe(
        `The reading of the Dependency API stopped where the org could not be reached (${code}), and was read again after the descriptions, and stopped again (${code}). The snapshot holds the first reading, of ${String(rows)} rows, which holds more rows.`,
      );
      expect(note?.details).toEqual({
        code,
        kept: 'first',
        first: { requests: first, rows },
        second: { requests: second, rows: 0, stopped: 'unreachable', code },
      });
      // The warnings are those of the first reading: none of the second, which read no row, is left.
      expect(ofReading(report).sort()).toEqual(['info CROSS_CHECK_READ_AGAIN', 'warning CROSS_CHECK_PARTIAL']);
    });

    it('says where the reading stopped where it stopped at the rest of the types, also when it is read again', async () => {
      // Every query for the types no query names fails: the types asked for by name were asked for to the end.
      mock.intercept = (request) => {
        const soql = request.query.get('q') ?? '';
        return request.path.endsWith('/tooling/query') &&
          soql.includes(` FROM ${DEPENDENCY_OBJECT}`) &&
          soql.includes(' NOT IN (')
          ? { status: 200, body: '{"records": [', halfway: 'cut' }
          : undefined;
      };
      const report = await snap(workspaceDir(), { tuning: { dependencies: { repeatAfterMs: 1 } } });

      expect(report.snapshot.status).toBe('complete');
      const rows = report.crossCheck?.rows ?? 0;
      expect(rows).toBe(rowsOf(metadata).length);
      // Both stopped with as many rows: the second is kept.
      expect(ofReading(report).sort()).toEqual(['info CROSS_CHECK_READ_AGAIN', 'warning CROSS_CHECK_PARTIAL']);
      const partial = report.issues.find((issue) => issue.code === 'CROSS_CHECK_PARTIAL');
      expect(partial?.message).toBe(
        '1 query of the Dependency API was cut off or failed. Rows are missing, or may be. The reading stopped where the org could not be reached (UND_ERR_SOCKET), at the query of the rows from the other types, and did not ask the queries after it: the rows of the other types were not asked for to the end. A reference that Salesforce knows and the analysis missed may go unseen.',
      );
      expect(partial?.details['stopped']).toMatchObject({ why: 'unreachable', code: 'UND_ERR_SOCKET', notAsked: [] });
      expect(report.issues.find((issue) => issue.code === 'CROSS_CHECK_READ_AGAIN')).toMatchObject({
        message: `The reading of the Dependency API stopped where the org could not be reached (UND_ERR_SOCKET), and was read again after the descriptions, and stopped again (UND_ERR_SOCKET). The snapshot holds the second reading, of ${String(rows)} rows.`,
        details: { kept: 'second' },
      });
    });

    it('asks in parts where a query is at the limit, with the ids the org listed its components with', async () => {
      // A query of this org gives at most 20 rows. No component of the project has that many rows to one type. The
      // reader takes an answer that holds half its limit as near it (decision record 0069), so it is given twice as
      // many: an answer is near the limit where this org cut it off.
      const LIMIT = 20;
      dependencies.limit = LIMIT;
      const dir = workspaceDir();
      const report = await snap(dir, { tuning: { dependencies: { rowsPerQuery: 2 * LIMIT } } });
      const all = rowsOf(metadata).length;
      // Per type, per pair of types and per group of components every row was found: no query is left near the limit.
      expect(report.crossCheck).toMatchObject({
        state: 'whole',
        rows: all,
        queriesCutOff: 0,
        queriesFailed: 0,
        queriesNotProven: 0,
      });
      expect(ofReading(report)).toEqual([]);
      expect(report.crossCheck?.comparison).toMatchObject({ missed: [], rowsNotMatched: 0 });
      // The third level names components by the ids of the listing, and the org knows them.
      const perComponent = dependencies.queries.filter((soql) => soql.includes('MetadataComponentId IN ('));
      expect(perComponent.length).toBeGreaterThan(2);
      // One query names every component of a type here, so a last one asks for the rows of every other
      // component, and gives none: the org listed them all.
      expect(dependencies.queries.some((soql) => soql.includes('MetadataComponentId NOT IN ('))).toBe(true);
      expect(report.crossCheck?.requests).toBe(dependencies.queries.length);
      expect(dependencies.queries[0]).toContain(` FROM ${FLOW_VERSION_OBJECT}`);
      expect(dependencies.queries[1]).toContain(` FROM ${EVERY_VERSION_OBJECT}`);
      for (const soql of dependencies.queries.slice(QUERIES_FOR_VERSIONS)) {
        expect(soql).toContain(` FROM ${DEPENDENCY_OBJECT}`);
      }

      // The same rows as one query gives of an org that has no limit.
      const store = openStore({ path: databaseOf(dir), driver, readOnly: true });
      const stored = readDependencyRows(store, 1);
      store.close();
      dependencies.limit = 2_000;
      const other = workspaceDir();
      await snap(other);
      const whole = openStore({ path: databaseOf(other), driver, readOnly: true });
      expect(stored).toEqual(readDependencyRows(whole, 1));
      whole.close();

      // Where a type has more components than one query names, the rows of a component the org did not list
      // cannot be asked for. The rows are the same, and the snapshot says what it cannot know.
      dependencies.limit = LIMIT;
      const many = workspaceDir();
      const unproven = await snap(many, { tuning: { dependencies: { rowsPerQuery: 2 * LIMIT, idsPerQuery: 8 } } });
      expect(unproven.crossCheck).toMatchObject({ state: 'partial', rows: all, queriesCutOff: 0, queriesFailed: 0 });
      const notProven = unproven.crossCheck?.queriesNotProven ?? 0;
      expect(notProven).toBeGreaterThan(0);
      expect(unproven.snapshot.status).toBe('complete');
      expect(besidesAccess(unproven.issues).filter((issue) => issue.stage === 'read')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'CROSS_CHECK_PARTIAL',
          message: `${String(notProven)} ${notProven === 1 ? 'query' : 'queries'} near the limit of rows, or that failed, ${notProven === 1 ? 'was' : 'were'} asked again component by component. The rows of a component the org did not list may be missing. A reference that Salesforce knows and the analysis missed may go unseen.`,
          component: null,
          details: { cutOff: 0, failed: 0, unproven: notProven, code: null, rows: all },
        },
      ]);
    });

    it('says that rows are missing when a part cannot be asked for in smaller parts, and compares what it has', async () => {
      dependencies.limit = 12;
      // The org refuses to be asked for single components, so a pair of types at the limit stays cut off.
      dependencies.refuse = (soql) => (soql.includes('MetadataComponentId IN (') ? 'MALFORMED_QUERY' : undefined);
      const report = await snap(workspaceDir(), { tuning: { dependencies: { rowsPerQuery: 12 } } });
      expect(report.snapshot.status).toBe('complete');
      expect(report.crossCheck?.state).toBe('partial');
      expect(report.crossCheck?.rows).toBeLessThan(rowsOf(metadata).length);
      const left = (report.crossCheck?.queriesCutOff ?? 0) + (report.crossCheck?.queriesFailed ?? 0);
      expect(left).toBeGreaterThan(0);
      expect(besidesAccess(report.issues).filter((issue) => issue.stage === 'read')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'CROSS_CHECK_PARTIAL',
          message: `${String(left)} ${left === 1 ? 'query' : 'queries'} of the Dependency API ${left === 1 ? 'was' : 'were'} cut off or failed. Rows are missing, or may be. A reference that Salesforce knows and the analysis missed may go unseen.`,
          component: null,
          details: {
            cutOff: report.crossCheck?.queriesCutOff,
            failed: report.crossCheck?.queriesFailed,
            unproven: 0,
            code: 'MALFORMED_QUERY',
            rows: report.crossCheck?.rows,
          },
        },
      ]);
      // The rows that came are compared. A reference of the analysis without a row says less now, and is still no issue.
      expect(report.crossCheck?.comparison).toMatchObject({ missed: [] });
      expect(report.crossCheck?.comparison?.onlyOrgLens.length).toBeGreaterThan(0);
      expect(report.analysis?.complete).toBe(true);
    });

    it('reads the versions of the flows and the rows within one limit of requests', async () => {
      dependencies.limit = 20;
      const report = await snap(workspaceDir(), { tuning: { dependencies: { rowsPerQuery: 20, requestsInAll: 3 } } });
      expect(report.snapshot.status).toBe('complete');
      // The queries for the versions took two of the three requests, and the rows the one that was left.
      expect(report.crossCheck).toMatchObject({ state: 'partial', requests: 3, code: 'REQUESTS_USED_UP' });
      expect(dependencies.queries).toHaveLength(3);
      expect(dependencies.queries[0]).toContain(` FROM ${FLOW_VERSION_OBJECT}`);
      expect(dependencies.queries[1]).toContain(` FROM ${EVERY_VERSION_OBJECT}`);
      expect(ofReading(report)).toEqual(['warning CROSS_CHECK_PARTIAL']);
    });

    it('asks the API when a snapshot that was interrupted is continued, and not before', async () => {
      metadata.maxFiles = 1;
      const dir = workspaceDir();
      await expect(snap(dir, { tuning: { failuresInARow: 3 } })).rejects.toMatchObject({ code: 'SOURCE_READ_FAILED' });
      expect(dependencies.queries).toEqual([]);

      metadata.maxFiles = 10_000;
      const events: SnapshotProgress[] = [];
      const report = await snap(dir, { onProgress: (event) => events.push(event) });
      expect(report.snapshot).toMatchObject({ id: 1, status: 'complete' });
      // The step is told before the first request, and after every query for rows with how far it is. The queries
      // for the versions of the flows count with them.
      const told = events.filter((event) => event.step === 'cross-checking');
      const asked = QUERIES_FOR_VERSIONS + QUERIES_FOR_ROWS;
      expect(dependencies.queries).toHaveLength(asked);
      expect(told).toEqual([
        { step: 'cross-checking', snapshot: 1, requests: 0, rows: 0 },
        ...Array.from({ length: QUERIES_FOR_ROWS }, (_, at) => ({
          step: 'cross-checking',
          snapshot: 1,
          requests: at + 1 + QUERIES_FOR_VERSIONS,
          rows: expect.any(Number) as number,
        })),
      ]);
      expect(told.at(-1)).toMatchObject({ requests: asked, rows: rowsOf(metadata).length });
      expect(events.at(-1)).toEqual({ step: 'analysing', snapshot: 1 });
      expect(report.crossCheck).toMatchObject({ state: 'whole', requests: asked, comparison: { missed: [] } });
    });

    it('replaces an earlier reading and its warning when a snapshot is continued, and keeps both without the cross-check', async () => {
      // A snapshot that was interrupted after the API was asked and before it ended: it holds a reading that
      // gave nothing, with the warning of that reading.
      const interrupted = async (): Promise<string> => {
        metadata.maxFiles = 1;
        const dir = workspaceDir();
        await expect(snap(dir, { tuning: { failuresInARow: 3 } })).rejects.toMatchObject({
          code: 'SOURCE_READ_FAILED',
        });
        metadata.maxFiles = 10_000;
        const store = openStore({ path: databaseOf(dir), driver });
        store.write(() => {
          writeDependencies(
            store,
            1,
            { rows: [], state: 'none', requests: 3, cutOff: 0, failed: 2, unproven: 0, code: 'INVALID_TYPE' },
            '2026-01-31T09:30:00.000Z',
          );
          addIssue(store, 1, {
            severity: 'warning',
            code: 'CROSS_CHECK_NOT_READ',
            message: 'The Dependency API of the org gave no answer (INVALID_TYPE).',
            componentKey: null,
            details: { code: 'INVALID_TYPE', requests: 3 },
          });
        });
        store.close();
        return dir;
      };

      // Continued, the snapshot asks again. What it says is about the reading it holds now.
      const again = await snap(await interrupted());
      expect(again.crossCheck).toMatchObject({ state: 'whole', rows: rowsOf(metadata).length });
      expect(ofReading(again).filter((issue) => issue.includes('CROSS_CHECK'))).toEqual([]);

      // Continued without the cross-check, the org is not asked, and what the snapshot had read stays.
      dependencies.queries.length = 0;
      const kept = await snap(await interrupted(), { crossCheck: false });
      expect(dependencies.queries).toEqual([]);
      expect(kept.crossCheck).toMatchObject({ state: 'none', code: 'INVALID_TYPE', comparison: null });
      expect(ofReading(kept).filter((issue) => issue.includes('CROSS_CHECK'))).toEqual([
        'warning CROSS_CHECK_NOT_READ',
      ]);
    });
  },
);
