/**
 * What `coverage` says about the cross-check of a snapshot of an org.
 *
 * The mock org of these tests holds Apex classes, which this phase does not analyse, so a snapshot of it has
 * nothing to compare (`org-snapshot.test.ts`). A test of the command line reaches the database only through
 * the engine. So the engine is wrapped here, and hands out the report of a real snapshot with a cross-check a
 * test sets. The tests of the engine show that it makes such a cross-check (`org-cross-check.test.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Engine from '@sf-orglens/engine';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const engineState = vi.hoisted(() => ({
  crossCheck: undefined as Engine.CrossCheckReport | null | undefined,
  analysed: true,
  issues: [] as Engine.SnapshotIssue[],
  /** What an answer names of the components the org did not list, or `undefined` for the answer of the engine. */
  notListed: undefined as Pick<Engine.ImpactReport['notCovered'], 'notListed' | 'notListedCutOff'> | undefined,
}));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  return {
    ...engine,
    openWorkspace: async (locator?: Engine.WorkspaceLocator): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator);
      const { notListed } = engineState;
      if (notListed !== undefined) {
        // The answer of a real snapshot, as one of a snapshot of an org that names such components would be.
        return {
          ...workspace,
          impact: async (source, component, query) => {
            const report = await workspace.impact(source, component, query);
            return {
              ...report,
              complete: false,
              mayMiss: notListed.notListed.length > 0,
              notCovered: { ...report.notCovered, ...notListed },
            };
          },
        };
      }
      if (engineState.crossCheck === undefined) return workspace;
      const { crossCheck, analysed, issues } = engineState;
      return {
        ...workspace,
        coverage: async (source, options) => {
          const report = await workspace.coverage(source, options);
          return {
            ...report,
            snapshot: { ...report.snapshot, kind: 'org', commit: null, apiVersion: '66.0' },
            analysis: analysed ? report.analysis : null,
            crossCheck,
            issues,
          };
        },
      };
    },
  };
});

const dirs = tempDirs();
afterEach(() => {
  engineState.crossCheck = undefined;
  engineState.analysed = true;
  engineState.issues = [];
  engineState.notListed = undefined;
  dirs.cleanUp();
});

const OBJECT = 'force-app/main/default/objects/Parcel__c';
const FILES: Readonly<Record<string, string>> = {
  'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n',
  'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }] }\n',
  [`${OBJECT}/Parcel__c.object-meta.xml`]:
    '<?xml version="1.0" encoding="UTF-8"?>\n<CustomObject xmlns="http://soap.sforce.com/2006/04/metadata">\n    <deploymentStatus>Deployed</deploymentStatus>\n    <label>Parcel</label>\n    <nameField>\n        <label>Parcel Name</label>\n        <type>Text</type>\n    </nameField>\n    <pluralLabel>Parcels</pluralLabel>\n    <sharingModel>ReadWrite</sharingModel>\n</CustomObject>\n',
};

/** A workspace with one snapshot. What its coverage says about a cross-check is set by the test. */
async function snapshotTaken(): Promise<string> {
  const dir = dirs.next();
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, ...path.split('/')), content);
  }
  expect(await orglens(dir, ['snapshot', 'work'])).toMatchObject({ code: 0 });
  return dir;
}

const READ: Omit<Engine.CrossCheckReport, 'comparison'> = {
  state: 'whole',
  readAt: '2026-02-01T08:30:00.000Z',
  requests: 1,
  rows: 40,
  queriesCutOff: 0,
  queriesFailed: 0,
  queriesNotProven: 0,
  code: null,
};

const NOTHING: Engine.CrossCheck = {
  rows: 40,
  rowsNotAnalysed: 0,
  notAnalysed: [],
  rowsNotMatched: 0,
  notListed: [],
  fromNotListed: [],
  rowsNotHeld: 0,
  rowsOtherVersion: 0,
  rowsCompared: 40,
  pairs: 38,
  agreed: 38,
  coveredByPart: 0,
  missed: [],
  notRead: [],
  throughComponent: [],
  throughBundle: [],
  noMetadata: [],
  throughLookup: [],
  byApplication: [],
  ofAggregate: [],
  polymorphic: [],
  recordPage: [],
  notFollowed: [],
  onlyOrgLens: [],
  notReported: [],
};

/**
 * The lines of the coverage after the ones about the analysis, and before the one about the descriptions of the
 * objects, which `descriptions.test.ts` tests.
 */
async function crossCheckLines(dir: string): Promise<string[]> {
  const shown = await orglens(dir, ['coverage', 'work']);
  expect(shown).toMatchObject({ code: 0, stderr: '' });
  const lines = shown.stdout.split('\n');
  const at = lines.findIndex((line) => line.startsWith('Cross-check:') || line.startsWith('The Dependency API'));
  const end = lines.findIndex((line) => line.startsWith('Descriptions:') || line.startsWith('The org was not asked'));
  return at === -1 ? [] : lines.slice(at, end === -1 ? undefined : end);
}

describe('the cross-check of a snapshot, as the coverage shows it', () => {
  it('says in one sentence each what was read and what was compared when the two agree', async () => {
    const dir = await snapshotTaken();
    // A snapshot of a repository has no cross-check, and the coverage says nothing about one.
    expect(await crossCheckLines(dir)).toEqual([]);

    engineState.crossCheck = { ...READ, comparison: NOTHING };
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 40 rows. No answer shows that a row is missing.',
      '40 rows were compared. They are 38 pairs of components: the analysis has 38 of them, has 0 as a reference to a part of the object Salesforce names, and missed 0.',
      '',
    ]);
    expect((await orglensJson(dir, ['coverage', 'work'])).data).toMatchObject({
      crossCheck: { state: 'whole', rows: 40, comparison: NOTHING },
    });
  });

  it('lists the pairs the analysis missed and the ones only it has, and counts what is not compared', async () => {
    const dir = await snapshotTaken();
    const only = Array.from({ length: 22 }, (_, index) => ({
      from: `CustomField:invoice__c.f${String(index).padStart(2, '0')}__c`,
      to: 'CustomField:invoice__c.amount__c',
    }));
    engineState.crossCheck = {
      ...READ,
      rows: 139,
      comparison: {
        rows: 139,
        rowsNotAnalysed: 61,
        notAnalysed: [
          { type: 'CustomMetadata', rows: 1 },
          { type: 'FlexiPage', rows: 60 },
        ],
        rowsNotMatched: 1,
        notListed: [],
        fromNotListed: [],
        rowsNotHeld: 2,
        rowsOtherVersion: 16,
        rowsCompared: 59,
        pairs: 58,
        agreed: 40,
        coveredByPart: 2,
        missed: [
          { from: 'CustomField:invoice__c.total__c', to: 'CustomField:invoice__c.status__c' },
          { from: 'LightningComponentBundle:invoicesummary', to: 'CustomField:invoice__c.status__c' },
          { from: 'ValidationRule:invoice__c.amount_positive', to: 'CustomField:invoice__c.amount__c' },
        ],
        notRead: [
          { from: 'ApexPage:invoicelist', to: 'CustomField:invoice__c.amount__c' },
          { from: 'AuraDefinitionBundle:invoicepanel', to: 'CustomField:invoice__c.status__c' },
        ],
        throughComponent: [
          { from: 'EmailTemplate:billing/invoice_lines_summary', to: 'ApexClass:keeper' },
          { from: 'EmailTemplate:billing/invoice_lines_summary', to: 'CustomField:invoice__c.amount__c' },
        ],
        throughBundle: [{ from: 'AuraDefinitionBundle:invoicepanel', to: 'LightningComponentBundle:invoicesummary' }],
        noMetadata: [
          { from: 'ApexClass:invoicetriggerhandler', to: 'CustomObject:aggregateresult' },
          { from: 'ApexClass:parsertorture', to: 'CustomObject:aggregateresult' },
        ],
        throughLookup: [{ from: 'Flow:invoice_line_orphan', to: 'CustomObject:invoice__c' }],
        byApplication: [{ from: 'CustomObject:invoice__c', to: 'FlexiPage:invoice_record_page' }],
        ofAggregate: [{ from: 'ApexClass:invoicelinetally', to: 'CustomField:invoice_line__c.status__c' }],
        polymorphic: [{ from: 'Flow:ledger_reminder', to: 'CustomObject:invoice__c' }],
        recordPage: [{ from: 'CustomObject:almanac__kav', to: 'FlexiPage:almanac_record_page' }],
        notFollowed: [{ from: 'ApexClass:invoiceselector', to: 'CustomObject:loginhistory' }],
        onlyOrgLens: only,
        notReported: [
          { reason: 'lookup', pairs: 7 },
          { reason: 'standard-field', pairs: 31 },
        ],
      },
    };
    // A pair from a type that an answer reads only in part is a warning of the analysis (decision records 0100 and 0101).
    engineState.issues = [
      {
        stage: 'analysis',
        severity: 'warning',
        code: 'REFERENCE_MISSED',
        message:
          'Salesforce reports that LightningComponentBundle:invoicesummary refers to CustomField:invoice__c.status__c.',
        component: 'LightningComponentBundle:invoicesummary',
        details: {
          from: 'LightningComponentBundle:invoicesummary',
          to: 'CustomField:invoice__c.status__c',
          origin: 'dependency-api',
        },
      },
      // A pair counted apart behind a relationship that was not followed is a warning too (decision record 0183).
      {
        stage: 'analysis',
        severity: 'warning',
        code: 'REFERENCE_MISSED',
        message: 'Salesforce reports that ApexClass:invoiceselector refers to CustomObject:loginhistory.',
        component: 'ApexClass:invoiceselector',
        details: {
          from: 'ApexClass:invoiceselector',
          to: 'CustomObject:loginhistory',
          origin: 'dependency-api',
          apart: 'notFollowed',
        },
      },
    ];
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 139 rows. No answer shows that a row is missing.',
      '61 rows are from a component of a type whose rows this version does not compare: CustomMetadata 1, FlexiPage 60.',
      '1 row names a component the org did not list, and is not compared.',
      '2 rows are from a component the snapshot does not hold or that was not analysed, and are not compared.',
      '16 rows are from a version of a flow that the snapshot does not hold, such as a draft, and are not compared.',
      '59 rows were compared. They are 58 pairs of components: the analysis has 40 of them, has 2 as a reference to a part of the object Salesforce names, missed 3, does not read 2, has 2 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, has 1 from an Aura component through the components it holds, extends or names, gives nothing on purpose for 2 to an object that holds no metadata, has 1 from a flow through a lookup field that leads to the object, has 1 from an object to a page through an application that assigns it, counts apart 1 to a field of the object of an aggregate query, which the code does not read, counts apart 1 from a flow to an object that a lookup of several objects can lead to, counts apart 1 from a knowledge article type to its record page, and counts apart 1 to an object behind a relationship that it did not follow.',
      '',
      'Salesforce reports these references, and the analysis has none. Each is an error of the analysis:',
      'FROM                                       TO',
      'CustomField:invoice__c.total__c            CustomField:invoice__c.status__c',
      'ValidationRule:invoice__c.amount_positive  CustomField:invoice__c.amount__c',
      '',
      'Salesforce reports this reference, and the analysis has none. It is from a type that an answer reads only in part, and is a warning of the analysis:',
      'FROM                                     TO',
      'LightningComponentBundle:invoicesummary  CustomField:invoice__c.status__c',
      '',
      // What an expression names is no error.
      'Salesforce reports these references, which expressions of Visualforce pages, Visualforce components or Aura components name, or of Visualforce components that email templates hold. This version does not read such expressions, and they are no error:',
      'FROM                               TO',
      'ApexPage:invoicelist               CustomField:invoice__c.amount__c',
      'AuraDefinitionBundle:invoicepanel  CustomField:invoice__c.status__c',
      '',
      // An email template holds a Visualforce component, which refers to the class (decision record 0198).
      'Salesforce reports these references from email templates, pages or Visualforce components to what Visualforce components they hold or pages they include refer to, also through others, or to what classes such components or pages name refer to. The analysis has each step on the way, and they are no error:',
      'FROM                                         TO',
      'EmailTemplate:billing/invoice_lines_summary  ApexClass:keeper',
      'EmailTemplate:billing/invoice_lines_summary  CustomField:invoice__c.amount__c',
      '',
      // An Aura component holds a component, which refers to another (decision record 0199).
      'Salesforce reports this reference from an Aura component to a component that the components it holds, extends or names refer to, also through others. The analysis has each step on the way, and it is no error:',
      'FROM                               TO',
      'AuraDefinitionBundle:invoicepanel  LightningComponentBundle:invoicesummary',
      '',
      // A type of Apex that holds no metadata is no error either (decision record 0110).
      'Salesforce reports these references to a type of Apex that it names as an object and that holds no metadata, such as the rows of a query with an aggregate function. The analysis gives nothing for such a type on purpose, and they are no error:',
      'FROM                             TO',
      'ApexClass:invoicetriggerhandler  CustomObject:aggregateresult',
      'ApexClass:parsertorture          CustomObject:aggregateresult',
      '',
      // A flow that names a lookup field reaches the object through the field (decision record 0159).
      'Salesforce reports this reference from a flow to an object. The flow names a lookup field that leads to the object, and no field or other part of it. The analysis has the reference to the field, which refers to the object, and it is no error:',
      'FROM                      TO',
      'Flow:invoice_line_orphan  CustomObject:invoice__c',
      '',
      // An application assigns a page to an object, and the analysis has the references from the application (decision
      // record 0160).
      'Salesforce reports this reference from an object to a page, which an application assigns to the object. The analysis has the references from the application to both, and it is no error:',
      'FROM                     TO',
      'CustomObject:invoice__c  FlexiPage:invoice_record_page',
      '',
      // An aggregate query names a field of the same name through a relationship (decision record 0172).
      'Salesforce reports this reference to a field of the object of a query with an aggregate function. The code reads a field of the same name through a lookup of that object in a query, and not this field, and it is no error:',
      'FROM                        TO',
      'ApexClass:invoicelinetally  CustomField:invoice_line__c.status__c',
      '',
      // A flow uses a lookup field of several objects, and Salesforce reports one of them (decision record 0193).
      'Salesforce reports this reference from a flow to an object. The flow uses a lookup field that can lead to records of several objects, this one among them, and no file of the flow names the object. Salesforce reports one of those objects, and it is no error:',
      'FROM                  TO',
      'Flow:ledger_reminder  CustomObject:invoice__c',
      '',
      // The record page of a knowledge article type, which no file assigns (decision record 0193).
      'Salesforce reports this reference from a knowledge article type to a Lightning page whose file says that it is the record page of the object. No file of the snapshot assigns the page, and it is no error:',
      'FROM                       TO',
      'CustomObject:almanac__kav  FlexiPage:almanac_record_page',
      '',
      // The code goes through a relationship whose end the analysis does not know (decision record 0183).
      'Salesforce reports this reference from a class or a trigger to an object. The code goes through a relationship that the analysis did not follow, since it does not know which object the relationship leads to, and a warning says so. The object can be the one at its end, so it is a warning of the analysis and no error:',
      'FROM                       TO',
      'ApexClass:invoiceselector  CustomObject:loginhistory',
      '',
      // One row names a component the org did not list, so a pair without a row can be the pair of that row.
      'The analysis has 22 references of a kind Salesforce reports, without a row that was compared. Either the analysis is wrong there, or the API left them out, or their rows are among those that are missing or not compared:',
      'FROM                           TO',
      ...only.slice(0, 20).map(({ from, to }) => `${from}  ${to}`),
      '2 more pairs: --json has all of them.',
      '',
      'The analysis has 38 more references of kinds the API does not report: lookup 7, standard-field 31.',
      '',
    ]);
    // The output for a script has every pair, and matches the schema.
    const json = await orglensJson(dir, ['coverage', 'work']);
    expect(json.data).toMatchObject({
      crossCheck: {
        comparison: {
          onlyOrgLens: only,
          throughComponent: [
            { from: 'EmailTemplate:billing/invoice_lines_summary', to: 'ApexClass:keeper' },
            { from: 'EmailTemplate:billing/invoice_lines_summary', to: 'CustomField:invoice__c.amount__c' },
          ],
          throughBundle: [{ from: 'AuraDefinitionBundle:invoicepanel', to: 'LightningComponentBundle:invoicesummary' }],
          ofAggregate: [{ from: 'ApexClass:invoicelinetally', to: 'CustomField:invoice_line__c.status__c' }],
          polymorphic: [{ from: 'Flow:ledger_reminder', to: 'CustomObject:invoice__c' }],
          recordPage: [{ from: 'CustomObject:almanac__kav', to: 'FlexiPage:almanac_record_page' }],
          notFollowed: [{ from: 'ApexClass:invoiceselector', to: 'CustomObject:loginhistory' }],
        },
      },
    });
  });

  it('says that rows are missing, with the code, when a query was cut off or failed', async () => {
    const dir = await snapshotTaken();
    engineState.crossCheck = {
      ...READ,
      state: 'partial',
      requests: 31,
      queriesCutOff: 1,
      queriesFailed: 2,
      code: 'TIMEOUT',
      comparison: { ...NOTHING, missed: [{ from: 'CustomField:a__c.b__c', to: 'CustomField:a__c.c__c' }], agreed: 37 },
    };
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 40 rows. Rows are missing, or may be: 3 queries were cut off or failed (TIMEOUT).',
      '40 rows were compared. They are 38 pairs of components: the analysis has 37 of them, has 0 as a reference to a part of the object Salesforce names, and missed 1.',
      '',
      'Salesforce reports this reference, and the analysis has none. It is an error of the analysis:',
      'FROM                   TO',
      'CustomField:a__c.b__c  CustomField:a__c.c__c',
      '',
    ]);

    // Every row of a component the org listed is there. A component it did not list could have rows.
    engineState.crossCheck = {
      ...READ,
      state: 'partial',
      requests: 212,
      queriesNotProven: 2,
      comparison: { ...NOTHING, onlyOrgLens: [{ from: 'CustomField:a__c.b__c', to: 'CustomField:a__c.c__c' }] },
    };
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 40 rows. Rows of a component the org did not list may be missing: 2 queries near the limit of the API, or that failed, were asked again component by component.',
      '40 rows were compared. They are 38 pairs of components: the analysis has 38 of them, has 0 as a reference to a part of the object Salesforce names, and missed 0.',
      '',
      'The analysis has 1 reference of a kind Salesforce reports, without a row that was compared. Either the analysis is wrong there, or the API left it out, or its row is among those that are missing or not compared:',
      'FROM                   TO',
      'CustomField:a__c.b__c  CustomField:a__c.c__c',
      '',
    ]);
    // Both at once.
    engineState.crossCheck = {
      ...READ,
      state: 'partial',
      queriesCutOff: 1,
      queriesNotProven: 1,
      code: null,
      comparison: NOTHING,
    };
    expect((await crossCheckLines(dir))[0]).toBe(
      'Cross-check: the Dependency API of Salesforce reports 40 rows. Rows are missing, or may be: 1 query was cut off or failed. Rows of a component the org did not list may be missing: 1 query near the limit of the API, or that failed, was asked again component by component.',
    );
  });

  it('says when nothing was compared: no answer of the API, no analysis, or a comparison it cannot show', async () => {
    const dir = await snapshotTaken();
    engineState.crossCheck = {
      ...READ,
      state: 'none',
      rows: 0,
      requests: 3,
      queriesFailed: 2,
      code: 'INVALID_TYPE',
      comparison: null,
    };
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce gave no answer (INVALID_TYPE). Nothing was compared.',
      '',
    ]);

    // The rows are there, and the analysis the snapshot has was made by a version whose comparison is not read.
    engineState.crossCheck = { ...READ, comparison: null };
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 40 rows. No answer shows that a row is missing.',
      'They were not compared by this version of OrgLens. Compare them with: orglens analyse work --snapshot 1',
      '',
    ]);

    engineState.analysed = false;
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 40 rows. No answer shows that a row is missing.',
      'They were not compared: the snapshot is not analysed.',
      '',
    ]);

    // A snapshot of an org that was taken without the cross-check says so.
    engineState.analysed = true;
    engineState.crossCheck = null;
    expect(await crossCheckLines(dir)).toEqual([
      'The Dependency API of Salesforce was not asked for this snapshot. Its analysis is not cross-checked.',
      '',
    ]);
    expect((await orglensJson(dir, ['coverage', 'work'])).data).toMatchObject({ crossCheck: null });
  });

  it('counts a single row and a single reference in the singular', async () => {
    const dir = await snapshotTaken();
    engineState.crossCheck = {
      ...READ,
      rows: 5,
      comparison: {
        ...NOTHING,
        rows: 5,
        rowsNotAnalysed: 1,
        notAnalysed: [{ type: 'FlexiPage', rows: 1 }],
        rowsNotHeld: 1,
        rowsOtherVersion: 1,
        rowsCompared: 3,
        pairs: 3,
        agreed: 1,
        notRead: [{ from: 'ApexPage:invoicelist', to: 'CustomObject:invoice__c' }],
        noMetadata: [{ from: 'ApexClass:parsertorture', to: 'CustomObject:aggregateresult' }],
        onlyOrgLens: [{ from: 'CustomField:a__c.b__c', to: 'CustomField:a__c.c__c' }],
        notReported: [{ reason: 'lookup', pairs: 1 }],
      },
    };
    expect(await crossCheckLines(dir)).toEqual([
      'Cross-check: the Dependency API of Salesforce reports 5 rows. No answer shows that a row is missing.',
      '1 row is from a component of a type whose rows this version does not compare: FlexiPage 1.',
      '1 row is from a component the snapshot does not hold or that was not analysed, and is not compared.',
      '1 row is from a version of a flow that the snapshot does not hold, such as a draft, and is not compared.',
      '3 rows were compared. They are 3 pairs of components: the analysis has 1 of them, has 0 as a reference to a part of the object Salesforce names, missed 0, does not read 1, and gives nothing on purpose for 1 to an object that holds no metadata.',
      '',
      'Salesforce reports this reference, which an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds. This version does not read such an expression, and it is no error:',
      'FROM                  TO',
      'ApexPage:invoicelist  CustomObject:invoice__c',
      '',
      'Salesforce reports this reference to a type of Apex that it names as an object and that holds no metadata, such as the rows of a query with an aggregate function. The analysis gives nothing for such a type on purpose, and it is no error:',
      'FROM                     TO',
      'ApexClass:parsertorture  CustomObject:aggregateresult',
      '',
      'The analysis has 1 reference of a kind Salesforce reports, without a row. Either the analysis is wrong there, or the API left it out:',
      'FROM                   TO',
      'CustomField:a__c.b__c  CustomField:a__c.c__c',
      '',
      'The analysis has 1 more reference of kinds the API does not report: lookup 1.',
      '',
    ]);

    // Each kind of pair that is no error is named alone where the others are not there.
    const { comparison } = engineState.crossCheck;
    if (comparison === null) throw new Error('The comparison is set above.');
    const sentence = async (): Promise<string | undefined> => (await crossCheckLines(dir))[4];
    engineState.crossCheck = { ...engineState.crossCheck, comparison: { ...comparison, pairs: 2, noMetadata: [] } };
    expect(await sentence()).toBe(
      '3 rows were compared. They are 2 pairs of components: the analysis has 1 of them, has 0 as a reference to a part of the object Salesforce names, missed 0, and does not read 1.',
    );
    engineState.crossCheck = { ...engineState.crossCheck, comparison: { ...comparison, pairs: 2, notRead: [] } };
    expect(await sentence()).toBe(
      '3 rows were compared. They are 2 pairs of components: the analysis has 1 of them, has 0 as a reference to a part of the object Salesforce names, missed 0, and gives nothing on purpose for 1 to an object that holds no metadata.',
    );
    // A pair from an email template through a Visualforce component it holds (decision record 0198).
    engineState.crossCheck = {
      ...engineState.crossCheck,
      comparison: {
        ...comparison,
        pairs: 2,
        notRead: [],
        noMetadata: [],
        throughComponent: [{ from: 'EmailTemplate:billing/invoice_lines_summary', to: 'ApexClass:keeper' }],
      },
    };
    expect((await crossCheckLines(dir)).slice(4, 9)).toEqual([
      '3 rows were compared. They are 2 pairs of components: the analysis has 1 of them, has 0 as a reference to a part of the object Salesforce names, missed 0, and has 1 from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes.',
      '',
      'Salesforce reports this reference from an email template, a page or a Visualforce component to what a Visualforce component it holds or a page it includes refers to, also through others, or to what a class such a component or page names refers to. The analysis has each step on the way, and it is no error:',
      'FROM                                         TO',
      'EmailTemplate:billing/invoice_lines_summary  ApexClass:keeper',
    ]);
    // Pairs from Aura components through the components they hold (decision record 0199).
    engineState.crossCheck = {
      ...engineState.crossCheck,
      comparison: {
        ...comparison,
        pairs: 3,
        notRead: [],
        noMetadata: [],
        throughBundle: [
          { from: 'AuraDefinitionBundle:invoicenudge', to: 'LightningComponentBundle:invoicesummary' },
          { from: 'AuraDefinitionBundle:invoicepanel', to: 'LightningComponentBundle:invoicesummary' },
        ],
      },
    };
    expect((await crossCheckLines(dir)).slice(4, 10)).toEqual([
      '3 rows were compared. They are 3 pairs of components: the analysis has 1 of them, has 0 as a reference to a part of the object Salesforce names, missed 0, and has 2 from an Aura component through the components it holds, extends or names.',
      '',
      'Salesforce reports these references from Aura components to components that the components they hold, extend or name refer to, also through others. The analysis has each step on the way, and they are no error:',
      'FROM                               TO',
      'AuraDefinitionBundle:invoicenudge  LightningComponentBundle:invoicesummary',
      'AuraDefinitionBundle:invoicepanel  LightningComponentBundle:invoicesummary',
    ]);
  });
});

/** A key as an answer holds it. The engine hands keys out, and takes none that a client made. */
type Key = Engine.ImpactReport['notCovered']['notListed'][number]['refersTo'];
/** The line below the components the org did not list where one of them is an email template. */
const PRIVATE_FOLDER =
  'One reason for an email template can be that it is in the private folder of a user, which Salesforce does not hand out: look at it in Salesforce, or move it to a public or shared folder and take a new snapshot. Another can be that an earlier version of OrgLens took the snapshot, which did not ask for every folder: a new snapshot holds the template then.';
const PARCEL = 'CustomObject:parcel__c' as Key;
const WEIGHT = 'CustomField:parcel__c.weight__c' as Key;

describe('the components the org did not list, which only the Dependency API names (decision record 0226)', () => {
  it('counts them in the coverage per type, and says where Salesforce may report more', async () => {
    const dir = await snapshotTaken();
    const comparison: Engine.CrossCheck = {
      ...NOTHING,
      rows: 46,
      rowsNotMatched: 6,
      notListed: [
        { type: 'CustomApplication', components: 1, rows: 1, whole: true },
        { type: 'EmailTemplate', components: 3, rows: 4, whole: true },
      ],
      fromNotListed: [
        { type: 'CustomApplication', name: 'Ledger', to: 'CustomObject:parcel__c' },
        { type: 'EmailTemplate', name: 'Receipt_Note', to: 'CustomObject:parcel__c' },
      ],
    };
    engineState.crossCheck = { ...READ, rows: 46, comparison };
    const lines = await crossCheckLines(dir);
    expect(lines.slice(1, 3)).toEqual([
      '6 rows name a component the org did not list, and are not compared.',
      '5 of them are from 4 components of an analysed type that the org did not list, which the snapshot does not hold: CustomApplication 1, EmailTemplate 3. An answer about a component that one of them refers to names it.',
    ]);
    expect((await orglensJson(dir, ['coverage', 'work'])).data).toMatchObject({ crossCheck: { comparison } });

    // The reading does not show that it read every row of such templates.
    const cut = { ...comparison.notListed[1], type: 'EmailTemplate', components: 1, rows: 1, whole: false };
    engineState.crossCheck = { ...READ, rows: 41, comparison: { ...NOTHING, rowsNotMatched: 1, notListed: [cut] } };
    expect((await crossCheckLines(dir))[2]).toBe(
      '1 of them is from 1 component of an analysed type that the org did not list, which the snapshot does not hold: EmailTemplate 1. An answer about a component that one of them refers to names it. Salesforce may report more of them of the type EmailTemplate: the reading does not show that it read every row of such components.',
    );
    const two = [cut, { ...cut, type: 'ReportType' }];
    engineState.crossCheck = { ...READ, rows: 42, comparison: { ...NOTHING, rowsNotMatched: 2, notListed: two } };
    expect((await crossCheckLines(dir))[2]).toMatch(
      /: EmailTemplate 1, ReportType 1\. .* Salesforce may report more of them of the types EmailTemplate, ReportType: the reading /,
    );
  });

  it('names them below an answer, each once with what it refers to, and says that they are no results', async () => {
    const dir = await snapshotTaken();
    const whole = await orglens(dir, ['impact', 'Parcel__c']);
    expect(whole).toMatchObject({ code: 0, stderr: '' });
    expect(whole.stdout).not.toContain('did not list');

    // The object that is asked about, and a field of it, which the object contains.
    engineState.notListed = {
      notListed: [
        { type: 'CustomApplication', name: 'Ledger', refersTo: PARCEL },
        { type: 'EmailTemplate', name: 'Receipt_Note', refersTo: WEIGHT },
        { type: 'EmailTemplate', name: 'Receipt_Note', refersTo: PARCEL },
        { type: 'EmailTemplate', name: 'tint__Reminder_Note', refersTo: PARCEL },
      ],
      notListedCutOff: [],
    };
    const answer = await orglens(dir, ['impact', 'Parcel__c']);
    // The answer may miss something of a type it covers: the exit code says so.
    expect(answer).toMatchObject({ code: 5, stderr: '' });
    const lines = answer.stdout.split('\n');
    expect(lines.find((line) => line.startsWith('The answer is not complete'))).toContain(
      'Salesforce reports 3 components that the org did not list and that refer to a component of the answer.',
    );
    const at = lines.findIndex((line) => line.startsWith('Salesforce reports that 3 components'));
    expect(lines.slice(at - 1, at + 6)).toEqual([
      '',
      'Salesforce reports that 3 components the org did not list refer to a component of the answer. The snapshot does not hold them, so nothing of them was read and they are no results. Salesforce may report only a part of what such a component refers to:',
      'TYPE               NAME                 REFERS TO',
      'CustomApplication  Ledger               CustomObject:parcel__c',
      'EmailTemplate      Receipt_Note         CustomField:parcel__c.weight__c, and 1 more',
      'EmailTemplate      tint__Reminder_Note  CustomObject:parcel__c',
      PRIVATE_FOLDER,
    ]);
    const json = await orglensJson(dir, ['impact', 'Parcel__c']);
    expect(json).toMatchObject({
      code: 5,
      data: { complete: false, mayMiss: true, notCovered: engineState.notListed },
    });

    // Only an email template can be in the private folder of a user.
    engineState.notListed = {
      notListed: [{ type: 'CustomApplication', name: 'Ledger', refersTo: PARCEL }],
      notListedCutOff: [],
    };
    const application = (await orglens(dir, ['impact', 'Parcel__c'])).stdout.split('\n');
    expect(application).toContain('CustomApplication  Ledger  CustomObject:parcel__c');
    expect(application).not.toContain(PRIVATE_FOLDER);

    // One alone, in the singular, and that Salesforce may report more of its type.
    engineState.notListed = {
      notListed: [{ type: 'EmailTemplate', name: 'Receipt_Note', refersTo: PARCEL }],
      notListedCutOff: ['EmailTemplate'],
    };
    const one = (await orglens(dir, ['impact', 'Parcel__c'])).stdout.split('\n');
    expect(one).toContain(PRIVATE_FOLDER);
    expect(one.find((line) => line.startsWith('The answer is not complete'))).toContain(
      'Salesforce reports 1 component that the org did not list and that refers to a component of the answer, and it may report more of them.',
    );
    expect(one).toContain(
      'Salesforce reports that 1 component the org did not list refers to a component of the answer. The snapshot does not hold it, so nothing of it was read and it is no result. Salesforce may report only a part of what such a component refers to:',
    );
    expect(one).toContain(
      'The org did not list every component of the type EmailTemplate, and the reading of the Dependency API of Salesforce does not show that it read every row of those it did not list. More of them may refer to a component of the answer and not be named here. See: orglens coverage work --snapshot 1',
    );
  });

  it('shows the first of many, and says without one that Salesforce may report some', async () => {
    const dir = await snapshotTaken();
    const notListed = Array.from({ length: 53 }, (_, index) => ({
      type: 'EmailTemplate',
      name: `Note_${String(index).padStart(2, '0')}`,
      refersTo: PARCEL,
    }));
    engineState.notListed = { notListed, notListedCutOff: [] };
    const many = (await orglens(dir, ['impact', 'Parcel__c'])).stdout.split('\n');
    expect(many.filter((line) => line.startsWith('EmailTemplate  Note_'))).toHaveLength(50);
    expect(many).toContain('EmailTemplate  Note_49  CustomObject:parcel__c');
    const more = many.indexOf('3 more components: --json has all of them.');
    expect(many[more + 1]).toBe(PRIVATE_FOLDER);
    expect((await orglensJson(dir, ['impact', 'Parcel__c'])).data).toMatchObject({
      notCovered: { notListed },
    });

    // No such component is known to refer to it, and Salesforce may report more of two types: the answer is not
    // complete, and misses nothing it knows of.
    engineState.notListed = { notListed: [], notListedCutOff: ['EmailTemplate', 'ReportType'] };
    const cut = await orglens(dir, ['impact', 'Parcel__c']);
    expect(cut).toMatchObject({ code: 0, stderr: '' });
    const lines = cut.stdout.split('\n');
    expect(lines.find((line) => line.startsWith('The answer is not complete'))).toContain(
      'Salesforce may report components of 2 types that the org did not list and that refer to a component of the answer.',
    );
    expect(lines).toContain(
      'The org did not list every component of the types EmailTemplate, ReportType, and the reading of the Dependency API of Salesforce does not show that it read every row of those it did not list. One of them may refer to a component of the answer and not be named here. See: orglens coverage work --snapshot 1',
    );
    expect(lines.some((line) => line.startsWith('Salesforce reports that'))).toBe(false);
    expect(await orglensJson(dir, ['impact', 'Parcel__c'])).toMatchObject({
      code: 0,
      data: { complete: false, mayMiss: false, notCovered: engineState.notListed },
    });
  });
});
