import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { OrgSource } from '../src/core/config/config.ts';
import {
  DEPENDENCY_OBJECT,
  EVERY_VERSION_OBJECT,
  FLOW_VERSION_OBJECT,
  queryOf,
  readDependencies,
  readFlowVersions,
  type DependencyLimits,
  type DependencyOptions,
  type DependencyQuery,
  type DependencyReading,
  type DependencyRow,
  type FlowVersionReading,
  type KeptDependencies,
} from '../src/sources/dependency-api.ts';
import { connectToOrg } from '../src/sources/org.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import {
  dependencyRow,
  mockDependencies,
  type MockDependencies,
  type MockDependencyRow,
  type MockEnd,
} from './helpers/mock-dependencies.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';

const ORG_ID = '00Dxx0000000001EAA';
const source: OrgSource = {
  name: 'prod',
  kind: 'org',
  description: null,
  orgId: ORG_ID,
  loginUrl: null,
  excludeTypes: [],
};
const FAST: Partial<DependencyLimits> = { requestMs: 2_000, repeats: 1, repeatAfterMs: 10 };
/** The mock org cuts an answer off at this many rows, in most tests here. */
const CUT = 5;
/**
 * The limit those tests give the reader. They are about the parts a reading asks for, not about where the limit
 * is. The reader takes an answer that holds half its limit as near it (decision record 0069), so with twice the
 * cut of the mock org an answer is near the limit exactly where the mock org cut it off.
 */
const LIMIT = 2 * CUT;

let mock: MockOrg;

async function read(options: DependencyOptions = {}): Promise<DependencyReading> {
  await seedCliLogin({ username: 'dev@example.com', orgId: ORG_ID, instanceUrl: mock.url, accessToken: 'the-session' });
  mock.sessions.add('the-session');
  const session = await connectToOrg(source, undefined, {});
  mock.requests.length = 0;
  return readDependencies(session, { ...options, limits: { ...FAST, ...options.limits } });
}

/** Asks the mock org which versions of its flows are active and latest, and which other versions they have. */
async function readVersions(limits: Partial<DependencyLimits> = {}): Promise<FlowVersionReading> {
  await seedCliLogin({ username: 'dev@example.com', orgId: ORG_ID, instanceUrl: mock.url, accessToken: 'the-session' });
  mock.sessions.add('the-session');
  const session = await connectToOrg(source, undefined, {});
  mock.requests.length = 0;
  return readFlowVersions(session, { limits: { ...FAST, ...limits } });
}

/** Rows of `FlowDefinition` as the Tooling API gives them. */
const DEFINITIONS: Record<string, string | null>[] = [
  {
    Id: '300xx0000000001AAA',
    DeveloperName: 'Invoice_Recalculate',
    NamespacePrefix: null,
    ActiveVersionId: '301xx0000000001AAA',
    LatestVersionId: '301xx0000000002AAA',
  },
  {
    Id: '300xx0000000002AAA',
    DeveloperName: 'Renew',
    NamespacePrefix: 'acme',
    ActiveVersionId: '301xx0000000003AAA',
    LatestVersionId: '301xx0000000003AAA',
  },
  // A flow no version of which is active, and one whose ids are not ids.
  {
    Id: '300xx0000000003AAA',
    DeveloperName: 'Never_Active',
    NamespacePrefix: null,
    ActiveVersionId: null,
    LatestVersionId: '301xx0000000004AAA',
  },
  { Id: '300xx0000000004AAA', DeveloperName: 'Odd', NamespacePrefix: '', ActiveVersionId: 'none', LatestVersionId: '' },
  // A row without a name says nothing.
  { Id: '300xx0000000005AAA', DeveloperName: '', NamespacePrefix: null, ActiveVersionId: null, LatestVersionId: null },
];
/**
 * Rows of `Flow` as the Tooling API gives them, one per version: the active and the latest version of a flow, which
 * the rows above name as well, and two older ones of it, in another length of the id; an older version of the flow
 * of a package, the latest version of a flow in the short length of its id, and one of the flow with odd ids; a
 * version of no flow the rows above name, and rows whose ids are not ids.
 */
const EVERY_VERSION: Record<string, string | null>[] = [
  { Id: '301xx0000000001AAA', DefinitionId: '300xx0000000001AAA' },
  { Id: '301xx0000000002AAA', DefinitionId: '300xx0000000001AAA' },
  { Id: '301xx0000000006AAA', DefinitionId: '300xx0000000001' },
  { Id: '301xx0000000005', DefinitionId: '300xx0000000001AAA' },
  { Id: '301xx0000000003AAA', DefinitionId: '300xx0000000002AAA' },
  { Id: '301xx0000000007AAA', DefinitionId: '300xx0000000002AAA' },
  { Id: '301xx0000000004', DefinitionId: '300xx0000000003AAA' },
  { Id: '301xx0000000008AAA', DefinitionId: '300xx0000000004AAA' },
  { Id: '301xx0000000009AAA', DefinitionId: '300xx0000000009AAA' },
  { Id: 'none', DefinitionId: '300xx0000000001AAA' },
  { Id: '301xx0000000010AAA', DefinitionId: null },
];
/** What the reading makes of the rows of `FlowDefinition` alone, sorted by flow. */
const VERSIONS = [
  { flow: 'Invoice_Recalculate', active: '301xx0000000001AAA', latest: '301xx0000000002AAA', others: [] },
  { flow: 'Never_Active', active: null, latest: '301xx0000000004AAA', others: [] },
  { flow: 'Odd', active: null, latest: null, others: [] },
  { flow: 'acme__Renew', active: '301xx0000000003AAA', latest: '301xx0000000003AAA', others: [] },
];
/** What it makes of them with the rows of `Flow`: the other versions of each flow, sorted. */
const WITH_OTHERS = [
  { ...VERSIONS[0], others: ['301xx0000000005', '301xx0000000006AAA'] },
  VERSIONS[1],
  { ...VERSIONS[2], others: ['301xx0000000008AAA'] },
  { ...VERSIONS[3], others: ['301xx0000000007AAA'] },
];

/** Rows from `count` components of one type to one component each of another type. */
function rowsOf(from: string, to: string, count: number, perComponent = 1): MockDependencyRow[] {
  const rows: MockDependencyRow[] = [];
  for (let at = 0; at < count; at += 1) {
    for (let target = 0; target < perComponent; target += 1) {
      const a: MockEnd = [from, `${from}_${String(at)}`];
      const b: MockEnd = [to, `${to}_${String(at)}_${String(target)}`];
      rows.push(dependencyRow(null, a, b));
    }
  }
  return rows;
}

/**
 * The first ten rows of an org that cuts an answer off at ten: its first answer is at the limit, and shows no type
 * but these three.
 */
const KNOWN = [
  ...rowsOf('ApexClass', 'CustomField', 4),
  ...rowsOf('Layout', 'CustomField', 3),
  ...rowsOf('CustomField', 'CustomField', 3),
];
/** The reader is told twice what such an org gives at most, so an answer is near the limit where it was cut off. */
const HALF: DependencyOptions = { limits: { rowsPerQuery: 20 } };

/** An org that cuts an answer off at 10 rows, and then leaves the rows of reports out of it where `hides` is set. */
function cutting(rows: readonly MockDependencyRow[], hides = true): MockDependencies {
  const org = mockDependencies(rows);
  org.limit = 10;
  if (hides) org.hidden = (row) => row['MetadataComponentType'] === 'Report';
  return org;
}

/**
 * The same org, whose answers to the queries `query` picks lack the rows of the component `name`. `saysSo`: whether
 * such an answer says that it holds as many rows as it gives. Otherwise it says what it said with those rows.
 */
function dropping(
  org: MockDependencies,
  query: (soql: string) => boolean,
  name: string,
  saysSo = true,
): MockDependencies {
  const answer = org.answer.bind(org);
  org.answer = (soql, metadata) => {
    const answered = answer(soql, metadata);
    if (!query(soql) || answered.status !== 200) return answered;
    const body = JSON.parse(answered.body) as { records: MockDependencyRow[] };
    const records = body.records.filter((row) => row['MetadataComponentName'] !== name);
    const says = saysSo ? { size: records.length, totalSize: records.length } : {};
    return { status: 200, body: JSON.stringify({ ...body, records, ...says }) };
  };
  return org;
}

/** A row of the mock org as the reader gives it. */
const asRow = (row: MockDependencyRow): DependencyRow => ({
  from: {
    type: row['MetadataComponentType'] ?? '',
    id: row['MetadataComponentId'] ?? '',
    name: row['MetadataComponentName'] ?? '',
    namespace: row['MetadataComponentNamespace'] ?? null,
  },
  to: {
    type: row['RefMetadataComponentType'] ?? '',
    id: row['RefMetadataComponentId'] ?? '',
    name: row['RefMetadataComponentName'] ?? '',
    namespace: row['RefMetadataComponentNamespace'] ?? null,
  },
});

const idsIn = (rows: readonly MockDependencyRow[], type: string): string[] => [
  ...new Set(
    rows.filter((row) => row['MetadataComponentType'] === type).map((row) => row['MetadataComponentId'] ?? ''),
  ),
];
/** What the condition of a query names, with nothing but `more` (decision record 0184). */
const query = (more: Partial<DependencyQuery> = {}): DependencyQuery => ({
  from: null,
  notFrom: 0,
  to: null,
  notTo: 0,
  components: 0,
  notComponents: 0,
  ...more,
});
/** The rows of a reading, each as `type name > type name`, sorted. */
const pairs = (reading: DependencyReading): string[] =>
  reading.rows.map(({ from, to }) => `${from.type} ${from.name} > ${to.type} ${to.name}`).sort();
const rowsFrom = (reading: DependencyReading, type: string): number =>
  reading.rows.filter((row) => row.from.type === type).length;
/** The queries for what is of no type that was asked for by name. */
const restsOf = (org: MockDependencies): string[] =>
  org.queries.filter((soql) => soql.includes(' WHERE MetadataComponentType NOT IN'));
const pairsOf = (rows: readonly MockDependencyRow[]): string[] =>
  rows
    .map(
      (row) =>
        `${row['MetadataComponentType'] ?? ''} ${row['MetadataComponentName'] ?? ''} > ${row['RefMetadataComponentType'] ?? ''} ${row['RefMetadataComponentName'] ?? ''}`,
    )
    .sort();

beforeAll(async () => {
  mock = await startMockOrg({ versions: ['65.0', '66.0'] });
});
afterAll(async () => {
  await mock.close();
});
afterEach(async () => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.intercept = null;
  mock.dependencies = null;
  mock.stall = false;
  await forgetCliLogins();
});

describe('reading the Dependency API', () => {
  it('reads the rows of a small org per type, and holds them against the query for every row', async () => {
    mock.dependencies = mockDependencies([
      dependencyRow(null, ['CustomField', 'Invoice__c.Total__c'], ['CustomField', 'Invoice__c.Amount__c']),
      dependencyRow(null, ['ValidationRule', 'Invoice__c.Amount_Positive'], ['CustomField', 'Invoice__c.Amount__c']),
      dependencyRow(null, ['ApexClass', 'InvoiceService'], ['CustomObject', 'Invoice__c']),
      dependencyRow(null, ['ApexClass', 'InvoiceService'], ['CustomObject', 'Account']),
      dependencyRow(null, ['ValidationRule', 'Invoice__c.Rate_Ok'], ['CustomMetadata', 'Billing_Rule.Default']),
      { ...dependencyRow(null, ['ApexClass', 'A'], ['ApexClass', 'B']), RefMetadataComponentNamespace: 'pkg' },
    ]);
    const reading = await read();
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, code: null });
    expect(pairs(reading)).toEqual([
      'ApexClass A > ApexClass B',
      'ApexClass InvoiceService > CustomObject Invoice',
      'ApexClass InvoiceService > StandardEntity Account',
      'CustomField Total > CustomField Amount',
      'ValidationRule Amount_Positive > CustomField Amount',
      'ValidationRule Rate_Ok > Billing_Rule__mdt Default',
    ]);
    expect(reading.rows.find((row) => row.to.name === 'B')?.to).toEqual({
      type: 'ApexClass',
      id: expect.stringMatching(/^0Zzxx\d{10}AAA$/) as string,
      name: 'B',
      namespace: 'pkg',
    });
    expect(reading.rows.find((row) => row.to.type === 'StandardEntity')?.to).toMatchObject({
      id: 'Account',
      namespace: null,
    });
    // The query for every row, one for each of the 17 types that are known to refer, and one for the rest. The
    // first answer does not stand for the org, however few rows it holds (decision record 0069).
    const where = mock.dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(where[0]).toBe('');
    expect(where.filter((one) => /^MetadataComponentType = '\w+'$/.test(one))).toHaveLength(17);
    expect(where.at(-1)).toMatch(/^MetadataComponentType NOT IN \(/);
    expect(where).toHaveLength(19);
    expect(reading.requests).toBe(19);
    expect(new Set(mock.asked())).toEqual(new Set(['GET /services/data/v66.0/tooling/query']));
  });

  it('does not take an answer as whole that holds fewer rows than the limit and was cut off', async () => {
    // The org cuts an answer off at 10 rows and then leaves out the rows it never hands out, here those of a
    // report. The answer for every row holds 8 rows, fewer than the limit, and lacks the rows of the fields: what
    // a large org did, which the reading took as whole.
    const rows = [
      ...rowsOf('Report', 'CustomField', 2),
      ...rowsOf('Layout', 'CustomField', 4),
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('CustomField', 'CustomField', 3),
    ];
    const dependencies = mockDependencies(rows);
    dependencies.limit = 10;
    dependencies.hidden = (row) => row['MetadataComponentType'] === 'Report';
    mock.dependencies = dependencies;
    const reading = await read({ limits: { rowsPerQuery: 10 } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows.filter((row) => row['MetadataComponentType'] !== 'Report')));
    const first = JSON.parse(dependencies.answer(dependencies.queries[0] ?? '').body) as {
      records: MockDependencyRow[];
    };
    expect(dependencies.queries[0]).not.toContain(' WHERE ');
    expect(first.records).toHaveLength(8);
    expect(first.records.some((row) => row['MetadataComponentType'] === 'CustomField')).toBe(false);
  });

  it('describes a query by what its condition names, never by an id', () => {
    expect(queryOf('')).toEqual(query());
    expect(queryOf("MetadataComponentType NOT IN ('ApexClass', 'Flow')")).toEqual(query({ notFrom: 2 }));
    expect(
      queryOf(
        "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField' AND " +
          "MetadataComponentId IN ('01pxx0000000001AAA', '01pxx0000000002AAA')",
      ),
    ).toEqual(query({ from: 'ApexClass', to: 'CustomField', components: 2 }));
    expect(
      queryOf(
        "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField', 'Flow', 'Layout') " +
          "AND MetadataComponentId NOT IN ('01pxx0000000001AAA')",
      ),
    ).toEqual(query({ from: 'ApexClass', notTo: 3, notComponents: 1 }));
  });

  it('says that rows may be missing where an answer below half the limit was cut off', async () => {
    // Most of what the org cut the answer for every row off with is left out of it: it holds 2 rows, fewer than
    // half the limit. The queries per type give rows it lacks, so it was cut off, and an answer below the limit
    // can be cut off on this org. No answer the reading took as whole is then proven so.
    const rows = [
      ...rowsOf('Report', 'CustomField', 8),
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('CustomField', 'CustomField', 4),
    ];
    const dependencies = mockDependencies(rows);
    dependencies.limit = 10;
    dependencies.hidden = (row) => row['MetadataComponentType'] === 'Report';
    mock.dependencies = dependencies;
    const reading = await read({ limits: { rowsPerQuery: 10 } });
    // It is the first answer that is counted: it was taken as whole, and lacks rows the reading holds.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(reading.rows).toHaveLength(8);
    // The reading keeps why, by what the condition of the query names and never by an id (decision record 0184).
    expect(reading.cuts).toEqual([{ why: 'lacking', query: query(), rows: 2, total: 2, lacking: 6, code: null }]);

    // The same where the answer for every row gives a row that no query per type gives again. Here it is the
    // query of the classes that is counted: its answer lacks a row of a class.
    const leavingOutAClass = (org: MockDependencies): MockDependencies => {
      const answer = org.answer.bind(org);
      org.answer = (soql, metadata) => {
        const answered = answer(soql, metadata);
        if (!soql.includes(' WHERE ')) return answered;
        const body = JSON.parse(answered.body) as { records: MockDependencyRow[] };
        const records = body.records.filter((row) => row['MetadataComponentName'] !== 'ApexClass_0');
        return {
          status: 200,
          body: JSON.stringify({ ...body, records, size: records.length, totalSize: records.length }),
        };
      };
      return org;
    };
    mock.dependencies = leavingOutAClass(mockDependencies(rowsOf('ApexClass', 'CustomField', 4)));
    const lacking = await read({ limits: { rowsPerQuery: 10 } });
    expect(lacking).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(lacking.rows).toHaveLength(4);
    expect(lacking.cuts).toEqual([
      { why: 'lacking', query: query({ from: 'ApexClass' }), rows: 3, total: 3, lacking: 1, code: null },
    ]);

    // The same where the query of another type is cut off as well, with no smaller part to ask for: the layouts
    // have more rows than a query gives, and no id of a layout is known here. Each of the two is counted, and
    // only the query of the classes because another answer shows it.
    const both = leavingOutAClass(
      mockDependencies([...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('Layout', 'CustomField', 12)]),
    );
    both.limit = 10;
    mock.dependencies = both;
    const two = await read({ limits: { rowsPerQuery: 10 } });
    expect(two).toMatchObject({ state: 'partial', cutOff: 2, disagreed: 1, failed: 0, unproven: 0 });
    // The layouts to the fields were near the limit with no id to ask them per component by, and the classes lack a row.
    expect(two.cuts).toEqual([
      {
        why: 'not-listed',
        query: query({ from: 'Layout', to: 'CustomField' }),
        rows: 10,
        total: 0,
        lacking: 10,
        code: null,
      },
      { why: 'lacking', query: query({ from: 'ApexClass' }), rows: 3, total: 3, lacking: 1, code: null },
    ]);
  });

  it('takes an answer that says it has more rows than it gave as near the limit', async () => {
    // Of the rows of the classes, the org cuts the answer off with 8 it then leaves out: the answer holds 2 rows.
    // Where it says nothing of the 8, the reading cannot see them, and takes the answer as whole: an answer that
    // lost more than half its rows after it was cut off looks like any other (decision record 0069).
    const hidden = Array.from({ length: 8 }, (_, at) =>
      dependencyRow(null, ['ApexClass', `Hidden_${String(at)}`], ['Report', `Report_${String(at)}`]),
    );
    const rows = [...hidden, ...rowsOf('ApexClass', 'CustomField', 4)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = 10;
    dependencies.hidden = (row) => row['RefMetadataComponentType'] === 'Report';
    mock.dependencies = dependencies;
    const ids = idsIn(rows, 'ApexClass');
    const blind = await read({ limits: { rowsPerQuery: 10 }, idsOfType: () => ids });
    expect(blind).toMatchObject({ state: 'whole', cutOff: 0, failed: 0 });
    expect(blind.rows).toHaveLength(2);

    // Where its total counts them, the answer is near the limit, and its parts give every row.
    dependencies.countsHidden = true;
    const counted = await read({ limits: { rowsPerQuery: 10 }, idsOfType: () => ids });
    expect(counted).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0 });
    expect(pairs(counted)).toEqual(pairsOf(rows.slice(8)));
  });

  it('gives the rows in the same order whatever order the org gives them in', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('CustomField', 'CustomField', 3)];
    mock.dependencies = mockDependencies(rows);
    const one = await read();
    mock.dependencies = mockDependencies([...rows].reverse());
    expect((await read()).rows).toEqual(one.rows);
    // The same row twice is one row.
    mock.dependencies = mockDependencies([...rows, ...rows]);
    expect((await read()).rows).toEqual(one.rows);
  });

  it('asks per type of the component that refers when one query does not give every row', async () => {
    const rows = [
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('CustomField', 'CustomField', 3),
      ...rowsOf('Layout', 'CustomField', 2),
      // Types the engine does not know by name: a lookup filter, and something else.
      ...rowsOf('LookupFilter', 'CustomField', 2),
      ...rowsOf('Odd_Thing', 'CustomField', 1),
    ];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    const asked = mock.dependencies.queries.map((soql) => soql.slice(soql.indexOf(' FROM ')));
    expect(asked[0]).toBe(' FROM MetadataComponentDependency');
    expect(asked).toContain(" FROM MetadataComponentDependency WHERE MetadataComponentType = 'ApexClass'");
    expect(asked).toContain(" FROM MetadataComponentDependency WHERE MetadataComponentType = 'WorkflowRule'");
    // What is of no type that was asked for by name is asked for at the end. It holds few rows, and the types it
    // shows are asked for by name all the same, since an answer below the limit can be cut off as well. Then the
    // rest is asked for again, until nothing is left.
    expect(asked).toContain(" FROM MetadataComponentDependency WHERE MetadataComponentType = 'LookupFilter'");
    expect(asked).toContain(" FROM MetadataComponentDependency WHERE MetadataComponentType = 'Odd_Thing'");
    const rests = asked.filter((soql) => soql.includes('MetadataComponentType NOT IN'));
    expect(rests).toHaveLength(2);
    expect(rests[0]).not.toContain("'LookupFilter'");
    expect(rests[1]).toContain("'LookupFilter', 'Odd_Thing'");
    expect(asked.at(-1)).toBe(rests[1]);
    expect(asked.at(-1)).toContain("'ApexClass'");
    expect(asked.at(-1)).not.toContain('Ref');
    // The first answer, 17 types that are known to refer, the rest, its 2 types and the rest again.
    expect(asked).toHaveLength(22);
  });

  it('holds a rest below half the limit against the rows of the types it did not leave out', async () => {
    // The first answer is near the limit, so it does not show what an answer below it lacks. The rest holds 2 rows
    // of lookup filters, fewer than half the limit, and the org cut it off with the rows of reports it leaves out:
    // the lookup filters have 4 rows. A reading that took the rest as whole would have lacked 2 of them.
    const rows = [
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('Layout', 'CustomField', 3),
      ...rowsOf('CustomField', 'CustomField', 3),
      ...rowsOf('Report', 'CustomField', 8),
      ...rowsOf('LookupFilter', 'CustomField', 4),
    ];
    const dependencies = mockDependencies(rows);
    dependencies.limit = 10;
    dependencies.hidden = (row) => row['MetadataComponentType'] === 'Report';
    mock.dependencies = dependencies;
    const reading = await read({ limits: { rowsPerQuery: 20 } });
    // The query of the lookup filters gives the rows the rest lacks: the rest was cut off.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows.filter((row) => row['MetadataComponentType'] !== 'Report')));
    const where = dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(where[0]).toBe('');
    const first = JSON.parse(dependencies.answer(dependencies.queries[0] ?? '').body) as {
      records: MockDependencyRow[];
    };
    expect(first.records).toHaveLength(10);
    const rest = where.findIndex((one) => one.startsWith('MetadataComponentType NOT IN ('));
    const answer = JSON.parse(dependencies.answer(dependencies.queries[rest] ?? '').body) as {
      records: MockDependencyRow[];
    };
    expect(answer.records.map((row) => row['MetadataComponentType'])).toEqual(['LookupFilter', 'LookupFilter']);
    expect(where.slice(rest + 1)).toContain("MetadataComponentType = 'LookupFilter'");

    // Where the rest gives every row of the types it shows, nothing is missing.
    const whole = mockDependencies(rows.filter((row) => row['MetadataComponentType'] !== 'Report'));
    whole.limit = 10;
    mock.dependencies = whole;
    const read2 = await read({ limits: { rowsPerQuery: 20 } });
    expect(read2).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0, code: null });
    expect(whole.queries.map((soql) => soql.split(' WHERE ')[1] ?? '')).toContain(
      "MetadataComponentType = 'LookupFilter'",
    );

    // The other way round: the rest gave a row that the query of its type does not give again. Then it is that
    // query whose answer lacks a row.
    mock.dependencies = dropping(
      cutting([...KNOWN, ...rowsOf('LookupFilter', 'CustomField', 4)], false),
      (soql) => soql.endsWith("MetadataComponentType = 'LookupFilter'"),
      'LookupFilter_0',
    );
    const other = await read(HALF);
    expect(other).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0 });
    expect(rowsFrom(other, 'LookupFilter')).toBe(4);
  });

  it('counts a rest below half the limit that a later rest shows to be cut off', async () => {
    // The first rest holds the 2 rows of the lookup filters, and the query of the lookup filters gives the same 2:
    // nothing there shows that the org cut the rest off with the rows of reports it leaves out. The rest after it
    // gives 2 rows of a type that the first rest did not leave out either, and did not give.
    const rows = [
      ...KNOWN,
      ...rowsOf('LookupFilter', 'CustomField', 2),
      ...rowsOf('Report', 'CustomField', 8),
      ...rowsOf('Odd_Thing', 'CustomField', 2),
    ];
    const dependencies = cutting(rows);
    mock.dependencies = dependencies;
    const reading = await read(HALF);
    expect(restsOf(dependencies)).toHaveLength(3);
    expect(restsOf(dependencies)[0]).not.toContain("'Odd_Thing'");
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0, requests: 23 });
    expect(pairs(reading)).toEqual(pairsOf(rows.filter((row) => row['MetadataComponentType'] !== 'Report')));

    // Where the org leaves as many rows out of the last rest as an answer holds, a further type stays unseen
    // behind it. The reading says that rows are missing all the same: the first rest is counted.
    const further = cutting([...rows, ...rowsOf('Report', 'CustomLabel', 10), ...rowsOf('Zed', 'CustomField', 3)]);
    mock.dependencies = further;
    const unseen = await read(HALF);
    expect(unseen).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1 });
    expect(rowsFrom(unseen, 'Zed')).toBe(0);
    expect(unseen.rows).toHaveLength(14);
  });

  it('asks for the types the last rest shows by name, and holds that rest against them', async () => {
    // One round: the rest is asked for once. It holds 2 of the 4 rows of the lookup filters, since the org cut
    // it off with the rows of reports. The lookup filters are asked for by name after it, and it is counted.
    const rows = [
      ...KNOWN,
      ...rowsOf('LookupFilter', 'CustomField', 2),
      ...rowsOf('Report', 'CustomField', 8),
      ...rowsOf('LookupFilter', 'CustomLabel', 2),
    ];
    const once = cutting(rows);
    mock.dependencies = once;
    const last = await read({ limits: { rowsPerQuery: 20, rounds: 1 } });
    expect(last).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0 });
    expect(rowsFrom(last, 'LookupFilter')).toBe(4);
    expect(restsOf(once)).toHaveLength(1);
    expect(once.queries.at(-1)).toMatch(/ WHERE MetadataComponentType = 'LookupFilter'$/);

    // Where the query of the type gives what the rest gave, no answer shows that a row is missing.
    const agreeing = cutting([...KNOWN, ...rowsOf('LookupFilter', 'CustomField', 2)], false);
    mock.dependencies = agreeing;
    const whole = await read({ limits: { rowsPerQuery: 20, rounds: 1 } });
    expect(whole).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0 });
    expect(whole.rows).toHaveLength(12);
    expect(restsOf(agreeing)).toHaveLength(1);
    expect(agreeing.queries.at(-1)).toMatch(/ WHERE MetadataComponentType = 'LookupFilter'$/);

    // A last rest near the limit is counted: no rest after it shows what it left out. The type it shows is asked
    // for by name all the same, here per component, which gives every row of it.
    const filters = rowsOf('LookupFilter', 'CustomField', 12);
    const near = cutting([...KNOWN, ...filters], false);
    mock.dependencies = near;
    const ids = idsIn(filters, 'LookupFilter');
    const counted = await read({ limits: { rowsPerQuery: 20, rounds: 1 }, idsOfType: () => ids });
    expect(counted).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 0, failed: 0, unproven: 0 });
    expect(counted.cuts).toEqual([
      { why: 'near-limit', query: query({ notFrom: 17 }), rows: 10, total: 10, lacking: 0, code: null },
    ]);
    expect(rowsFrom(counted, 'LookupFilter')).toBe(12);
    expect(restsOf(near)).toHaveLength(1);
    // With a rest after it, which shows nothing more, nothing is counted.
    near.queries.length = 0;
    const asked = await read({ ...HALF, idsOfType: () => ids });
    expect(asked).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0 });
    expect(restsOf(near)).toHaveLength(2);

    // Six rests in a row, each of which shows one type that the rest before did not give: the type the sixth
    // shows is asked for by name, and no rest is asked for after that. Each rest lacks rows that a later query
    // gave, the sixth 2 of the 7 rows of its type, so each is counted. A seventh type stays unseen.
    const types = ['T1', 'T2', 'T3', 'T4', 'T5'];
    const chain = cutting([
      ...KNOWN,
      ...rowsOf('T1', 'CustomField', 5),
      ...rowsOf('Report', 'CustomField', 5),
      ...types.slice(1).flatMap((type) => rowsOf(type, 'CustomField', 5)),
      ...rowsOf('T6', 'CustomField', 7),
      ...rowsOf('T7', 'CustomField', 3),
    ]);
    mock.dependencies = chain;
    const six = await read(HALF);
    expect(restsOf(chain)).toHaveLength(6);
    expect(chain.queries.at(-1)).toMatch(/ WHERE MetadataComponentType = 'T6'$/);
    expect(six).toMatchObject({ state: 'partial', cutOff: 6, disagreed: 6, failed: 0, requests: 30 });
    expect(rowsFrom(six, 'T6')).toBe(7);
    expect(rowsFrom(six, 'T7')).toBe(0);
    expect(six.rows).toHaveLength(42);
  });

  it('holds the rest against a row of a type that is never asked for by name', async () => {
    // A type whose name cannot stand in a query as it is. The first answer gives its row, and the rest, which
    // leaves out only the types that were asked for by name, has to give it again.
    const odd = {
      ...dependencyRow(null, ['ApexClass', 'X'], ['CustomField', 'Invoice__c.Amount__c']),
      MetadataComponentType: 'Odd-Type',
    };
    const rows = [...rowsOf('ApexClass', 'CustomField', 2), odd];
    mock.dependencies = mockDependencies(rows);
    const given = await read();
    expect(given).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0 });
    expect(given.rows).toHaveLength(3);
    expect(mock.dependencies.queries.some((soql) => soql.includes('Odd-Type'))).toBe(false);

    // An org whose queries with a condition never give that row: the rest lacks it.
    const dependencies = mockDependencies(rows);
    const answer = dependencies.answer.bind(dependencies);
    dependencies.answer = (soql, metadata) => {
      const answered = answer(soql, metadata);
      if (!soql.includes(' WHERE ') || answered.status !== 200) return answered;
      const body = JSON.parse(answered.body) as { records: MockDependencyRow[] };
      const records = body.records.filter((row) => row['MetadataComponentType'] !== 'Odd-Type');
      return {
        status: 200,
        body: JSON.stringify({ ...body, records, size: records.length, totalSize: records.length }),
      };
    };
    mock.dependencies = dependencies;
    const lacking = await read();
    expect(lacking).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0 });
    expect(lacking.rows).toHaveLength(3);
  });

  it('does not hold a rest near the limit against the types it shows', async () => {
    // The rest is cut off at the limit, on an org that leaves nothing out: it gives 4 of the 7 rows of a type it
    // shows. That is what a rest near the limit is expected to do. Its types are asked for by name, and the rest
    // again.
    const rows = [
      ...KNOWN,
      ...rowsOf('LookupFilter', 'CustomField', 6),
      ...rowsOf('Odd_Thing', 'CustomField', 7),
      ...rowsOf('Zed', 'CustomField', 4),
    ];
    mock.dependencies = cutting(rows, false);
    const reading = await read(HALF);
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows));
  });

  it('says that a query failed where the org refuses a type by name that only the rest showed', async () => {
    // The rest gave the rows of the type, and nothing asks for them a second time: the query that should have
    // is the one that failed. This is not known to happen on an org.
    const dependencies = cutting([...KNOWN, ...rowsOf('Odd_Thing', 'CustomField', 2)], false);
    dependencies.refuse = (soql) =>
      soql.includes("MetadataComponentType = 'Odd_Thing'") ? 'INVALID_TYPE_FOR_OPERATION' : undefined;
    mock.dependencies = dependencies;
    const reading = await read(HALF);
    expect(reading).toMatchObject({
      state: 'partial',
      cutOff: 0,
      disagreed: 0,
      failed: 1,
      code: 'INVALID_TYPE_FOR_OPERATION',
    });
    expect(reading.rows).toHaveLength(12);
  });

  it('holds the rest within a type below half the limit against the rows of the types of target it did not leave out', async () => {
    // The classes are near the limit and are asked for per type of target. What is left of them holds 2 rows to
    // pages, fewer than half the limit, and the org cut it off with the rows to reports it leaves out: there are
    // 4 rows to pages.
    const rows = [
      ...rowsOf('ApexClass', 'CustomField', 6),
      ...rowsOf('ApexClass', 'Layout', 4),
      ...rowsOf('ApexClass', 'Report', 8),
      ...rowsOf('ApexClass', 'ApexPage', 4),
    ];
    const dependencies = mockDependencies(rows);
    dependencies.limit = 10;
    dependencies.hidden = (row) => row['RefMetadataComponentType'] === 'Report';
    mock.dependencies = dependencies;
    const reading = await read({ limits: { rowsPerQuery: 20 } });
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows.filter((row) => row['RefMetadataComponentType'] !== 'Report')));
    const where = dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    const rest = "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField', 'Layout')";
    expect(where).toContain(rest);
    expect(where.slice(where.indexOf(rest) + 1)).toContain(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'ApexPage'",
    );
    expect(where).toContain(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('ApexPage', 'CustomField', 'Layout')",
    );

    // Where the rest gives every row of the types it shows, nothing is missing.
    const whole = mockDependencies(rows.filter((row) => row['RefMetadataComponentType'] !== 'Report'));
    whole.limit = 10;
    mock.dependencies = whole;
    expect(await read({ limits: { rowsPerQuery: 20 } })).toMatchObject({
      state: 'whole',
      cutOff: 0,
      disagreed: 0,
      failed: 0,
      unproven: 0,
      code: null,
    });

    // The other way round: the rest gave a row that the query of its pair of types does not give again.
    mock.dependencies = dropping(
      cutting(
        [
          ...rowsOf('ApexClass', 'CustomField', 8),
          ...rowsOf('ApexClass', 'Layout', 2),
          ...rowsOf('ApexClass', 'ApexPage', 4),
        ],
        false,
      ),
      (soql) => soql.endsWith("RefMetadataComponentType = 'ApexPage'"),
      'ApexClass_0',
    );
    expect(await read(HALF)).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0 });

    // A type of target the org refuses by name comes with every rest, beside a type that a rest shows and that
    // is then asked for by name: no rest lacks a row, and nothing is counted.
    const refusing = cutting(
      [
        ...rowsOf('ApexClass', 'CustomField', 8),
        ...rowsOf('ApexClass', 'CustomLabel', 2),
        ...rowsOf('ApexClass', 'ApexPage', 2),
      ],
      false,
    );
    refusing.refuse = (soql) =>
      soql.includes("RefMetadataComponentType = 'CustomLabel'") ? 'INVALID_TYPE_FOR_OPERATION' : undefined;
    mock.dependencies = refusing;
    const refused = await read(HALF);
    expect(refused).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0 });
    expect(refused.rows).toHaveLength(12);
  });

  it('asks for the types of target the last rest of a type shows by name, and holds that rest against them', async () => {
    // One round: the rest of the types of target is asked for once. It holds 2 of the 4 rows to pages, since the
    // org cut it off with the rows to reports. The rows to pages are asked for by name after it, and it is counted.
    const rows = [
      ...rowsOf('ApexClass', 'CustomField', 8),
      ...rowsOf('ApexClass', 'Layout', 2),
      ...rowsOf('ApexClass', 'Report', 8),
      ...rowsOf('ApexClass', 'ApexPage', 4),
    ];
    const once = mockDependencies(rows);
    once.limit = 10;
    once.hidden = (row) => row['RefMetadataComponentType'] === 'Report';
    mock.dependencies = once;
    const last = await read({ limits: { rowsPerQuery: 20, rounds: 1 } });
    expect(last).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(last.rows.filter((row) => row.to.type === 'ApexPage')).toHaveLength(4);
    const ofClasses = (org: MockDependencies): string[] =>
      org.queries
        .map((soql) => soql.split(' WHERE ')[1] ?? '')
        .filter((where) => where.startsWith("MetadataComponentType = 'ApexClass' AND "));
    expect(ofClasses(once).filter((where) => where.includes('NOT IN'))).toHaveLength(1);
    expect(ofClasses(once).at(-1)).toBe(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'ApexPage'",
    );

    // Where the query of the pair of types gives what the rest gave, no answer shows that a row is missing.
    const agreeing = mockDependencies(rows.filter((row) => row['RefMetadataComponentType'] !== 'Report'));
    agreeing.limit = 10;
    mock.dependencies = agreeing;
    const whole = await read({ limits: { rowsPerQuery: 20, rounds: 1 } });
    expect(whole).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0 });
    expect(whole.rows).toHaveLength(14);
    expect(ofClasses(agreeing).filter((where) => where.includes('NOT IN'))).toHaveLength(1);
    expect(ofClasses(agreeing).at(-1)).toBe(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'ApexPage'",
    );
  });

  it('finds a type that only the rest shows, and asks for it by name', async () => {
    // Seven types that the engine does not know, each with as many rows as a query gives: the first query shows
    // one of them, and the rest shows the next one every time.
    const rows = ['Aa', 'Bb', 'Cc', 'Dd'].flatMap((type) => rowsOf(type, 'CustomField', 3));
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = 3;
    const reading = await read({ limits: { rowsPerQuery: 6, rounds: 6 } });
    // A type alone is at the limit too, so it is asked per type of target, and per component, of which no id
    // is known here.
    expect(reading.state).toBe('partial');
    expect(pairs(reading)).toEqual(pairsOf(rows));
    // With too few rounds, a type stays unseen and the reading says that rows are missing.
    mock.dependencies.queries.length = 0;
    const short = await read({ limits: { rowsPerQuery: 6, rounds: 2 } });
    expect(short.state).toBe('partial');
    expect(short.rows.length).toBeLessThan(rows.length);
  });

  it('asks per pair of types where one type alone is at the limit', async () => {
    const rows = [
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('ApexClass', 'CustomObject', 4),
      ...rowsOf('ApexClass', 'ApexClass', 3),
      ...rowsOf('CustomField', 'CustomField', 2),
    ];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    const where = mock.dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField'");
    // The rest holds the rows to a class and to a standard object, and is at the limit. A class is a type that
    // can be asked for by name, so it is, and the rest is asked for again without it.
    expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField')");
    expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'ApexClass'");
    expect(where).toContain(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('ApexClass', 'CustomField')",
    );
    // A type that is not at the limit is not asked for per pair.
    expect(where.some((one) => one.startsWith("MetadataComponentType = 'CustomField' AND"))).toBe(false);
  });

  it('never names a standard object as the type of a target, and reads its rows with the rest', async () => {
    // The mock org refuses a condition that names `StandardEntity`, as Salesforce does.
    const standard = rowsOf('ApexClass', 'CustomObject', 3);
    expect(standard.every((row) => row['RefMetadataComponentType'] === 'StandardEntity')).toBe(true);
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...standard, ...rowsOf('CustomField', 'CustomField', 2)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    expect(dependencies.queries.filter((soql) => soql.includes('StandardEntity'))).toEqual([]);
    expect(dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '')).toContain(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField')",
    );
    // The mock org does refuse such a condition: alone, and first, last or in the middle of a list.
    for (const condition of [
      "RefMetadataComponentType = 'StandardEntity'",
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField', 'StandardEntity')",
      "RefMetadataComponentType NOT IN ('StandardEntity', 'CustomField')",
      "RefMetadataComponentType NOT IN ('ApexClass', 'StandardEntity', 'CustomField')",
      "RefMetadataComponentType NOT IN ('StandardEntity')",
    ]) {
      const answer = dependencies.answer(`${dependencies.queries[0] ?? ''} WHERE ${condition}`);
      expect(answer).toMatchObject({ status: 400 });
      expect(answer.body).toContain('INVALID_TYPE_FOR_OPERATION');
    }
    // It answers a condition on the type of the component that refers, and a type with a name that is like it.
    for (const condition of [
      "MetadataComponentType = 'StandardEntity'",
      "MetadataComponentType NOT IN ('ApexClass', 'StandardEntity')",
      "RefMetadataComponentType = 'StandardEntityX'",
    ]) {
      expect(dependencies.answer(`${dependencies.queries[0] ?? ''} WHERE ${condition}`)).toMatchObject({ status: 200 });
    }
  });

  it('says that rows are missing when the rest does not bring a row that is known to be of it', async () => {
    // An org that answers the rest and leaves the rows to standard objects out of it. Nothing has shown that
    // Salesforce puts them in, and the rest is the only query that asks for them.
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('ApexClass', 'CustomObject', 3)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    const answer = dependencies.answer.bind(dependencies);
    dependencies.answer = (soql) => {
      const answered = answer(soql);
      if (!soql.includes('RefMetadataComponentType NOT IN') || answered.status !== 200) return answered;
      const body = JSON.parse(answered.body) as { records: MockDependencyRow[] };
      const records = body.records.filter((row) => row['RefMetadataComponentType'] !== 'StandardEntity');
      return { status: 200, body: JSON.stringify({ ...body, records, size: records.length }) };
    };
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    // The query for all classes showed one row to a standard object before it was cut off, and the rest did
    // not bring it again.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, failed: 0 });
    expect(reading.rows.length).toBeLessThan(rows.length);
    // The rest of the classes was taken as whole, and lacks the row the query for every class gave.
    expect(reading.cuts).toEqual([
      { why: 'lacking', query: query({ from: 'ApexClass', notTo: 1 }), rows: 0, total: 3, lacking: 1, code: null },
    ]);
  });

  it('asks for the rows to standard objects per component where the rest is at the limit', async () => {
    // 3 classes that refer to a field, and 12 that each refer to one standard object.
    const rows = [...rowsOf('ApexClass', 'CustomField', 3), ...rowsOf('ApexClass', 'CustomObject', 12)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    const ids = idsIn(rows, 'ApexClass');
    const reading = await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 }, idsOfType: () => ids });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    expect(dependencies.queries.filter((soql) => soql.includes('StandardEntity'))).toEqual([]);
    const where = dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    // The rows to a field are asked for by name. The rest holds the rows to standard objects and is at the
    // limit, with no type left to name: it is asked for per group of classes, and once for every other class.
    const rest = "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField')";
    expect(where).toContain(rest);
    expect(where.some((one) => one.startsWith(`${rest} AND MetadataComponentId IN (`))).toBe(true);
    expect(where.filter((one) => one.startsWith(`${rest} AND MetadataComponentId NOT IN (`))).toHaveLength(1);

    // Without the ids of the classes, the rest cannot be asked for in smaller parts, and the reading says so.
    const blind = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(blind).toMatchObject({ state: 'partial', cutOff: 1, failed: 0 });
    expect(blind.cuts).toEqual([
      { why: 'not-listed', query: query({ from: 'ApexClass', notTo: 1 }), rows: 5, total: 0, lacking: 5, code: null },
    ]);

    // Where every row the type shows is to a standard object, no type is left out of the rest: the rest is the
    // query for the whole type, which is not asked a second time, and its rows are asked for per class.
    const only = rowsOf('ApexClass', 'CustomObject', 12);
    const alone = mockDependencies(only);
    alone.limit = CUT;
    mock.dependencies = alone;
    const all = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 },
      idsOfType: () => idsIn(only, 'ApexClass'),
    });
    expect(all).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0 });
    expect(pairs(all)).toEqual(pairsOf(only));
    const asked = alone.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(asked.filter((one) => one.includes('Ref'))).toEqual([]);
    expect(asked.filter((one) => one === "MetadataComponentType = 'ApexClass'")).toHaveLength(1);
    expect(
      asked.some((one) => one.startsWith("MetadataComponentType = 'ApexClass' AND MetadataComponentId IN (")),
    ).toBe(true);
  });

  it('leaves the rows of a type of target that the org refuses by name to the rest', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('ApexClass', 'CustomLabel', 3)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    dependencies.refuse = (soql) =>
      soql.includes("RefMetadataComponentType = 'CustomLabel'") ? 'INVALID_TYPE_FOR_OPERATION' : undefined;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    // The rest gave the rows of the type that got no answer, so nothing is missing.
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    const where = dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(where.filter((one) => one.includes("RefMetadataComponentType = 'CustomLabel'"))).toHaveLength(1);
    expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField')");

    // The type that is refused by name has more rows than a query gives: the rest is at the limit with no type
    // left to name, and is asked for per group of classes.
    const many = [...rowsOf('ApexClass', 'CustomField', 3), ...rowsOf('ApexClass', 'CustomLabel', 12)];
    const large = mockDependencies(many);
    large.limit = CUT;
    large.refuse = dependencies.refuse;
    mock.dependencies = large;
    const perClass = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 },
      idsOfType: () => idsIn(many, 'ApexClass'),
    });
    expect(perClass).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0 });
    expect(pairs(perClass)).toEqual(pairsOf(many));
  });

  describe('with rows the org filters by another type of target than it writes (decision record 0185)', () => {
    /**
     * Classes that refer to 4 fields and to 3 users. The org writes `User` as the type of target of a row to a user
     * and filters it as a standard object: a condition that names `User` does not give it, as nebula-logger on a
     * scratch org showed, and one that leaves `User` out does, as decision record 0185 expects.
     */
    const ROWS = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('ApexClass', 'User', 3)];
    const filtering = (rows: readonly MockDependencyRow[] = ROWS): MockDependencies => {
      const dependencies = mockDependencies(rows);
      dependencies.limit = CUT;
      dependencies.filteredAs = (row) => (row['RefMetadataComponentType'] === 'User' ? 'StandardEntity' : undefined);
      return dependencies;
    };
    const whereOf = (org: MockDependencies): string[] => org.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');

    it('does not hold the query that names their type against them where a query that leaves it out gave them', async () => {
      const dependencies = filtering();
      mock.dependencies = dependencies;
      const reading = await read({ limits: { rowsPerQuery: LIMIT } });
      expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null, cuts: [] });
      expect(pairs(reading)).toEqual(pairsOf(ROWS));
      expect(reading.notAsWritten).toEqual([{ type: 'User', rows: 3 }]);
      expect(reading.scope.wholeTypes).toContain('ApexClass');
      // The query that names the type gave nothing, and the rest that leaves it out gave the three rows.
      const where = whereOf(dependencies);
      expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'User'");
      expect(where).toContain(
        "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField', 'User')",
      );
      // The mock org does filter so: the condition that names the type gives none of them.
      const named = dependencies.answer(
        `${dependencies.queries[0] ?? ''} WHERE MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'User'`,
      );
      expect(JSON.parse(named.body)).toMatchObject({ records: [] });
    });

    it('holds the query that names their type against a row that no query that leaves it out gave', async () => {
      // The org leaves the rows to users out of the rest as well. The row to a user that the query for every class
      // gave before it was cut off came with no query that leaves the type out, so nothing shows that the org filters
      // it by another type: the query that names the type lacks it.
      const dependencies = filtering();
      mock.dependencies = dependencies;
      const answer = dependencies.answer.bind(dependencies);
      dependencies.answer = (soql) => {
        const answered = answer(soql);
        if (!soql.includes('RefMetadataComponentType NOT IN') || answered.status !== 200) return answered;
        const body = JSON.parse(answered.body) as { records: MockDependencyRow[] };
        const records = body.records.filter((row) => row['RefMetadataComponentType'] !== 'User');
        return { status: 200, body: JSON.stringify({ ...body, records, size: records.length, totalSize: 0 }) };
      };
      const reading = await read({ limits: { rowsPerQuery: LIMIT } });
      expect(reading).toMatchObject({ state: 'partial', cutOff: 1, failed: 0 });
      expect(reading.notAsWritten).toEqual([]);
      expect(reading.cuts).toEqual([
        { why: 'lacking', query: query({ from: 'ApexClass', to: 'User' }), rows: 0, total: 0, lacking: 1, code: null },
      ]);
      expect(reading.scope.wholeTypes).not.toContain('ApexClass');
    });

    it('still holds a query without a condition on the type of target against them', async () => {
      // The query for every row is taken as whole: the org leaves the rows of one class out of it and says so. It
      // asks for every row, so it lacks the rows of that class also where the org filters one of them otherwise.
      const dependencies = dropping(filtering(), (soql) => !soql.includes(' WHERE '), 'ApexClass_1');
      mock.dependencies = dependencies;
      const reading = await read({ limits: { rowsPerQuery: LIMIT } });
      expect(reading).toMatchObject({ state: 'partial', cutOff: 1, failed: 0 });
      expect(pairs(reading)).toEqual(pairsOf(ROWS));
      expect(reading.notAsWritten).toEqual([{ type: 'User', rows: 3 }]);
      // It lacks the field and the user of that class, and the user of a class after the row it was cut off at. Two of
      // the three are rows the org filters otherwise.
      expect(reading.cuts).toEqual([{ why: 'lacking', query: query(), rows: 4, total: 4, lacking: 3, code: null }]);
    });

    it('still holds a rest that leaves other types out against them', async () => {
      // Classes that refer to 4 fields, a label and 2 users. The first answers are cut off before the users, so only the
      // first rest of the classes, which leaves out the field and the label, shows them, and the next round names
      // them. That first rest lacks the user of one class, and says so. The second rest, which leaves `User` out too,
      // gives both users: the org filters them by another type. Then the first rest, which does not leave that other
      // type out, should have given both, and it is counted. The query that names `User` is not.
      const rows = [
        ...rowsOf('ApexClass', 'CustomField', 4),
        ...rowsOf('ApexClass', 'CustomLabel', 1),
        ...rowsOf('ApexClass', 'User', 2),
      ];
      const first = "RefMetadataComponentType NOT IN ('CustomField', 'CustomLabel')";
      const dependencies = dropping(filtering(rows), (soql) => soql.endsWith(first), 'ApexClass_1');
      mock.dependencies = dependencies;
      const reading = await read({ limits: { rowsPerQuery: LIMIT } });
      expect(pairs(reading)).toEqual(pairsOf(rows));
      expect(reading.notAsWritten).toEqual([{ type: 'User', rows: 2 }]);
      expect(reading).toMatchObject({ state: 'partial', cutOff: 1, failed: 0 });
      expect(reading.cuts).toEqual([
        { why: 'lacking', query: query({ from: 'ApexClass', notTo: 2 }), rows: 1, total: 1, lacking: 1, code: null },
      ]);
      const where = whereOf(dependencies);
      expect(where).toContain(`MetadataComponentType = 'ApexClass' AND ${first}`);
      expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'User'");
    });

    it('counts only a type built as a name', async () => {
      // Classes that refer to 2 fields, a label and 2 components of a type whose name has spaces, which the org filters
      // as a field: the query that names `CustomField` gives them, though they do not write that type. No condition
      // can name their type, so they are not counted. The rest that leaves the field out does not give them, and is
      // counted as lacking them.
      const odd = [
        ...rowsOf('ApexClass', 'CustomField', 2),
        ...rowsOf('ApexClass', 'User Of The Setup', 2),
        ...rowsOf('ApexClass', 'CustomLabel', 1),
      ];
      const dependencies = filtering(odd);
      dependencies.filteredAs = (row) =>
        row['RefMetadataComponentType'] === 'User Of The Setup' ? 'CustomField' : undefined;
      mock.dependencies = dependencies;
      const reading = await read({ limits: { rowsPerQuery: LIMIT } });
      expect(reading.notAsWritten).toEqual([]);
      expect(pairs(reading)).toEqual(pairsOf(odd));
      const pair = dependencies.answer(
        `${dependencies.queries[0] ?? ''} WHERE MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField'`,
      );
      const types = (JSON.parse(pair.body) as { records: MockDependencyRow[] }).records.map(
        (row) => row['RefMetadataComponentType'],
      );
      expect(types).toContain('User Of The Setup');
      expect(whereOf(dependencies).filter((where) => where.includes('User Of'))).toEqual([]);
      expect(reading.cuts).toEqual([
        { why: 'lacking', query: query({ from: 'ApexClass', notTo: 2 }), rows: 0, total: 0, lacking: 2, code: null },
      ]);
    });
  });

  it('asks for a rest once where the org refuses by name every type of target that the rest showed', async () => {
    // One row of the classes to a standard object, four to fields, and then rows to labels. The first answers are
    // cut off before the labels, so only the rest of the classes shows them. The org refuses them by name: the
    // round puts no type on the list, and the rest after it would be the query that was asked before it.
    const rest = "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField')";
    const labels = "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomLabel'";
    const org = (labelRows: number): MockDependencies => {
      const dependencies = mockDependencies([
        ...rowsOf('ApexClass', 'CustomObject', 1),
        ...rowsOf('ApexClass', 'CustomField', 4),
        ...rowsOf('ApexClass', 'CustomLabel', labelRows),
      ]);
      dependencies.limit = CUT;
      dependencies.refuse = (soql) => (soql.endsWith(labels) ? 'INVALID_TYPE_FOR_OPERATION' : undefined);
      return dependencies;
    };
    const asked = (dependencies: MockDependencies): string[] =>
      dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '').filter((where) => where.includes('Ref'));
    const healthy = org(2);
    mock.dependencies = healthy;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(healthy.rows));
    // The fields by name, the rest, which shows the labels, the labels by name, and no rest after that.
    expect(asked(healthy)).toEqual([
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField'",
      rest,
      labels,
    ]);

    // The rest lacks the row to the standard object, which the first answer gave. It is one query, counted once.
    const lacking = org(2);
    const answer = lacking.answer.bind(lacking);
    lacking.answer = (soql) => {
      const answered = answer(soql);
      if (!soql.endsWith(rest) || answered.status !== 200) return answered;
      const body = JSON.parse(answered.body) as { records: MockDependencyRow[] };
      const records = body.records.filter((row) => row['RefMetadataComponentType'] !== 'StandardEntity');
      return {
        status: 200,
        body: JSON.stringify({ ...body, records, size: records.length, totalSize: records.length }),
      };
    };
    mock.dependencies = lacking;
    const counted = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(counted).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0 });
    expect(pairs(counted)).toEqual(pairsOf(lacking.rows));
    expect(asked(lacking).filter((where) => where === rest)).toHaveLength(1);

    // More labels than an answer gives: the rest is near the limit. With no type left to name after the round, the
    // answer it gave is the one whose rows are asked for per group of classes.
    const large = org(6);
    mock.dependencies = large;
    const perClass = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 },
      idsOfType: () => idsIn(large.rows, 'ApexClass'),
    });
    expect(perClass).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0 });
    expect(pairs(perClass)).toEqual(pairsOf(large.rows));
    expect(asked(large).filter((where) => where === rest)).toHaveLength(1);
    expect(asked(large).some((where) => where.startsWith(`${rest} AND MetadataComponentId IN (`))).toBe(true);
  });

  it('asks for the whole type per component when the org refuses the list of types of the rest', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('ApexClass', 'CustomObject', 3)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    // The test org has not shown that it answers a list of types of the target. An org that does not:
    dependencies.refuse = (soql) =>
      soql.includes('RefMetadataComponentType NOT IN') ? 'INVALID_TYPE_FOR_OPERATION' : undefined;
    const ids = idsIn(rows, 'ApexClass');
    const reading = await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 }, idsOfType: () => ids });
    // The conditions on the id of a component need no list of types, and give every row of the classes.
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    const where = dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(where.filter((one) => one.includes('RefMetadataComponentType NOT IN'))).toHaveLength(1);
    expect(
      where.some((one) => one.startsWith("MetadataComponentType = 'ApexClass' AND MetadataComponentId IN (")),
    ).toBe(true);

    // Without the ids of the classes there is no other way to ask, and the reading says that rows are missing.
    const blind = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(blind).toMatchObject({ state: 'partial', cutOff: 1, failed: 0, code: 'INVALID_TYPE_FOR_OPERATION' });
    expect(blind.rows.length).toBeLessThan(rows.length);
  });

  it('does not leave the rows of a type to the rest when its query took too long or broke off', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('ApexClass', 'CustomLabel', 3)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    dependencies.refuse = (soql) =>
      soql.includes("RefMetadataComponentType = 'CustomLabel'") ? 'QUERY_TIMEOUT' : undefined;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    // A rest with these rows in it would take longer still. The type is counted, and the rest leaves it out.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, code: 'QUERY_TIMEOUT' });
    expect(reading.cuts).toEqual([
      {
        why: 'failed',
        query: query({ from: 'ApexClass', to: 'CustomLabel' }),
        rows: 0,
        total: 0,
        lacking: 0,
        code: 'QUERY_TIMEOUT',
      },
    ]);
    expect(dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '')).toContain(
      "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField', 'CustomLabel')",
    );
  });

  it('asks for the rest per component after the last round, where a type is still left to name', async () => {
    // Three types of target with more rows each than a query gives: every rest shows one more type.
    const rows = ['CustomField', 'CustomLabel', 'CustomPermission'].flatMap((to) => rowsOf('ApexClass', to, 6));
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    const ids = idsIn(rows, 'ApexClass');
    const reading = await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 32, rounds: 1 }, idsOfType: () => ids });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows));
  });

  it('asks per group of components where a pair of types is at the limit, and halves a group that is', async () => {
    // 12 classes with 2 rows each, and one class with 4.
    const rows = [...rowsOf('ApexClass', 'CustomField', 12, 2), ...rowsOf('ApexClass', 'CustomObject', 1, 4)];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const ids = idsIn(rows, 'ApexClass');
    const reading = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 4 },
      idsOfType: (type) => (type === 'ApexClass' ? ids : []),
    });
    // Every row is there. The classes are more than one query names, so no query can ask for the rows of a class
    // that is not among the ids, and the reading says that it cannot know of one.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 0, failed: 0, unproven: 1, code: null });
    expect(reading.cuts).toEqual([
      {
        why: 'unproven',
        query: query({ from: 'ApexClass', to: 'CustomField' }),
        rows: 24,
        total: 0,
        lacking: 0,
        code: null,
      },
    ]);
    expect(pairs(reading)).toEqual(pairsOf(rows));
    // The rows of every listed class are whole. Those of a class the org did not list may be missing.
    expect(reading.scope).toMatchObject({ doubtful: [], unproven: ['ApexClass'] });
    expect(reading.scope.wholeTypes).toContain('ApexClass');
    const groups = mock.dependencies.queries
      .filter((soql) => soql.includes('MetadataComponentId IN'))
      .map((soql) => (soql.match(/'0Zzxx/g) ?? []).length);
    // Four ids give 8 rows, which is over the limit, so each group is asked for again in two halves.
    expect(groups).toContain(4);
    expect(groups).toContain(2);
    expect(Math.max(...groups)).toBe(4);
    expect(mock.dependencies.queries.some((soql) => soql.includes('MetadataComponentId NOT IN'))).toBe(false);

    // Where one query names every class, a last query asks for the rows of every other class. It gives none
    // here, and the reading is whole.
    mock.dependencies.queries.length = 0;
    const proven = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 },
      idsOfType: (type) => (type === 'ApexClass' ? ids : []),
    });
    expect(proven).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null });
    expect(pairs(proven)).toEqual(pairsOf(rows));
    expect(mock.dependencies.queries.filter((soql) => soql.includes('MetadataComponentId NOT IN'))).toHaveLength(1);
  });

  it('reads the rows of a component the org did not list, or says that they are missing', async () => {
    // 12 classes with one row each. The listing knows 10 of them: two were made after it, say.
    const rows = rowsOf('ApexClass', 'CustomField', 12);
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const ids = idsIn(rows, 'ApexClass');
    const most = await read({ limits: { rowsPerQuery: LIMIT }, idsOfType: () => ids.slice(0, 10) });
    expect(most).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0 });
    expect(pairs(most)).toEqual(pairsOf(rows));

    // The listing knows 6. The other 6 are as many as a query gives: the query for them is cut off.
    const half = await read({ limits: { rowsPerQuery: LIMIT }, idsOfType: () => ids.slice(0, 6) });
    expect(half).toMatchObject({ state: 'partial', cutOff: 1, failed: 0, unproven: 0 });
    expect(half.rows.length).toBeLessThan(rows.length);

    // More ids than one query names: the 6 other classes cannot be asked for, and the reading says so.
    const unknown = await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 3 }, idsOfType: () => ids.slice(0, 6) });
    expect(unknown).toMatchObject({ state: 'partial', cutOff: 0, failed: 0, unproven: 1 });
  });

  it('holds the answers per component against the rows the other queries gave', async () => {
    // 12 classes with one row each. The query of the classes shows the row of the first class before it is cut
    // off. The org leaves that row out of every answer to a query that names the type of the target: the query
    // of the pair of types, which is near the limit all the same by what it says it holds, and the queries per
    // group of classes. So the answer of the group with that class lacks a row the reading holds.
    const rows = rowsOf('ApexClass', 'CustomField', 12);
    const ids = idsIn(rows, 'ApexClass');
    const leavingOut = (): MockDependencies => {
      const org = dropping(
        mockDependencies(rows),
        (soql) => (soql.split(' WHERE ')[1] ?? '').includes('RefMetadataComponentType'),
        'ApexClass_0',
        false,
      );
      org.limit = CUT;
      return org;
    };
    mock.dependencies = leavingOut();
    const listed = await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 }, idsOfType: () => ids });
    expect(listed).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(pairs(listed)).toEqual(pairsOf(rows));
    expect(mock.dependencies.queries.filter((soql) => soql.includes('MetadataComponentId NOT IN'))).toHaveLength(1);

    // Where the org did not list that class, the row is one for the query of every other class, which lacks it.
    const first = rows[0]?.['MetadataComponentId'] ?? '';
    mock.dependencies = leavingOut();
    const unlisted = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 16 },
      idsOfType: () => ids.filter((id) => id !== first),
    });
    expect(unlisted).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    expect(pairs(unlisted)).toEqual(pairsOf(rows));
    expect(mock.dependencies.queries.filter((soql) => soql.includes('MetadataComponentId NOT IN'))).toHaveLength(1);
  });

  it('does not trust the groups when a row the pair gave does not come again', async () => {
    // An org that answers a condition on the id with no row: because it reads the id otherwise, say.
    const rows = rowsOf('ApexClass', 'CustomField', 12);
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    mock.intercept = (request) =>
      (request.query.get('q') ?? '').includes('MetadataComponentId IN')
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }) }
        : undefined;
    const reading = await read({ limits: { rowsPerQuery: LIMIT }, idsOfType: () => idsIn(rows, 'ApexClass') });
    // The pair of types is counted, once, and no group is taken as whole and counted beside it.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 0, unproven: 0 });
    // The groups of the pair count as the pair, with the rows of it that did not come again.
    expect(reading.cuts).toEqual([
      {
        why: 'not-again',
        query: query({ from: 'ApexClass', to: 'CustomField' }),
        rows: 0,
        total: 0,
        lacking: 5,
        code: null,
      },
    ]);
    // The query for every other class is not asked: what the groups gave says nothing.
    expect(dependencies.queries.some((soql) => soql.includes('MetadataComponentId NOT IN'))).toBe(false);
  });

  it('holds what the groups gave against the reading where the reading stops among them', async () => {
    // Five classes with one row each, as many as the org gives at most: the pair of types is near the limit and
    // is asked for per group of two classes. The org answers a condition on the id with no row, as in the test
    // before. The reading stops at its limit of requests after two of the three groups.
    const rows = rowsOf('ApexClass', 'CustomField', 5);
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    mock.intercept = (request) =>
      (request.query.get('q') ?? '').includes('MetadataComponentId IN')
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }) }
        : undefined;
    const reading = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 2, requestsInAll: 5 },
      idsOfType: () => idsIn(rows, 'ApexClass'),
    });
    // The rows the pair gave cannot be looked for in every group: the third was not asked. So each of the two
    // answers that came is held against the reading, and each lacks the rows of its two classes.
    expect(reading).toMatchObject({
      state: 'partial',
      requests: 5,
      cutOff: 2,
      disagreed: 2,
      failed: 1,
      code: 'REQUESTS_USED_UP',
    });
    expect(reading.rows).toHaveLength(5);

    // The same where the org no longer accepts the session when the second group is asked for: the answer of the
    // first group is held against the reading, and no query follows the one that was refused.
    let queries = 0;
    mock.intercept = (request) => {
      if (!request.path.endsWith('/tooling/query')) return undefined;
      queries += 1;
      if (queries === 5) mock.sessions.clear();
      return queries < 5 && (request.query.get('q') ?? '').includes('MetadataComponentId IN')
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }) }
        : undefined;
    };
    const lost = await read({
      limits: { rowsPerQuery: LIMIT, idsPerQuery: 2 },
      idsOfType: () => idsIn(rows, 'ApexClass'),
    });
    expect(lost).toMatchObject({
      state: 'partial',
      requests: 5,
      cutOff: 1,
      disagreed: 1,
      failed: 1,
      code: 'INVALID_SESSION_ID',
    });
    expect(queries).toBe(5);
  });

  it('says that rows are missing when one component alone is at the limit', async () => {
    const rows = rowsOf('ApexClass', 'CustomField', 2, 7);
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const ids = idsIn(rows, 'ApexClass');
    const reading = await read({ limits: { rowsPerQuery: LIMIT }, idsOfType: () => ids });
    // Both are near the limit. No answer shows that another one was cut off.
    expect(reading).toMatchObject({ state: 'partial', cutOff: 2, disagreed: 0, failed: 0 });
    // Each group of one component that is at the limit, by the number of its ids.
    const alone = query({ from: 'ApexClass', to: 'CustomField', components: 1 });
    expect(reading.cuts).toEqual([
      { why: 'near-limit', query: alone, rows: 5, total: 5, lacking: 0, code: null },
      { why: 'near-limit', query: alone, rows: 5, total: 5, lacking: 0, code: null },
    ]);
    expect(reading.rows).toHaveLength(10);
    // The rows of the two classes are in doubt, and those of the type as a whole are not (decision record 0179).
    expect(reading.scope).toMatchObject({ doubtful: ids.map((id) => id.slice(0, 15)).sort(), unproven: [] });
    expect(reading.scope.wholeTypes).toContain('ApexClass');

    // A class that is given with its id in both lengths is one component: it is asked for once, by the longer
    // id, and counted once.
    mock.dependencies.queries.length = 0;
    const both = await read({
      limits: { rowsPerQuery: LIMIT },
      idsOfType: () => ids.flatMap((id) => [id.slice(0, 15), id]),
    });
    expect(both).toMatchObject({ state: 'partial', cutOff: 2, disagreed: 0, failed: 0 });
    expect(both.cuts).toEqual(reading.cuts);
    const named = mock.dependencies.queries.flatMap(
      (soql) => /MetadataComponentId IN \(([^)]*)\)$/.exec(soql)?.[1] ?? [],
    );
    expect(named).toEqual([
      ids
        .map((id) => `'${id}'`)
        .sort()
        .join(', '),
      ...ids.map((id) => `'${id}'`).sort(),
    ]);
  });

  it('does not ask per component when the ids it has are not the ones of the rows', async () => {
    const rows = rowsOf('ApexClass', 'CustomField', 12);
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    // No id at all. The pair of types is counted for being near the limit, not because answers disagree: this
    // is what the step that reads the test org tells apart (`disagreed`).
    expect(await read({ limits: { rowsPerQuery: LIMIT } })).toMatchObject({
      state: 'partial',
      cutOff: 1,
      disagreed: 0,
    });
    // Ids of something else: asking per id would give nothing, and look complete.
    mock.dependencies.queries.length = 0;
    const other = await read({ limits: { rowsPerQuery: LIMIT }, idsOfType: () => ['0Axxx0000000001AAA'] });
    expect(other).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 0 });
    // The rows of the classes as a whole are in doubt (decision record 0179).
    expect(other.scope.wholeTypes).not.toContain('ApexClass');
    expect(other.scope.wholeTypes).toContain('CustomField');
    expect(mock.dependencies.queries.some((soql) => soql.includes('MetadataComponentId IN'))).toBe(false);
    // An id that is none never stands in a query.
    mock.dependencies.queries.length = 0;
    await read({ limits: { rowsPerQuery: LIMIT }, idsOfType: () => ["x' OR Id != '", ...idsIn(rows, 'ApexClass')] });
    expect(mock.dependencies.queries.some((soql) => soql.includes(' OR '))).toBe(false);
  });

  it('queries one object, and only reads', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 12, 2), ...rowsOf('CustomField', 'CustomField', 7)];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 8 }, idsOfType: (type) => idsIn(rows, type) });
    expect(mock.dependencies.queries.length).toBeGreaterThan(20);
    for (const soql of mock.dependencies.queries) {
      expect(soql).toMatch(new RegExp(`^SELECT [A-Za-z, ]+ FROM ${DEPENDENCY_OBJECT}( WHERE |$)`));
      // No query inside the query: one SELECT, and one FROM.
      expect(soql.match(/\b(?:SELECT|FROM)\b/gi)).toHaveLength(2);
    }
    expect(mock.dependencies.queries.some((soql) => soql.includes('MetadataComponentId NOT IN'))).toBe(true);
    expect(DEPENDENCY_OBJECT).toBe('MetadataComponentDependency');
    expect(new Set(mock.requests.map((request) => `${request.method} ${request.path}`))).toEqual(
      new Set(['GET /services/data/v66.0/tooling/query']),
    );
  });

  it('gives a reading that says so when the org does not have the API', async () => {
    mock.dependencies = null;
    const reading = await read();
    // It stops after the third query in a row that the org refused.
    expect(reading).toMatchObject({ rows: [], state: 'none', requests: 3, cutOff: 0, code: 'INVALID_TYPE' });
  });

  it('goes on when the query for everything is refused and the queries per type are answered', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('Odd_Thing', 'CustomField', 1)];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.refuse = (soql) => (soql.includes(' WHERE ') ? undefined : 'QUERY_TIMEOUT');
    const reading = await read();
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
  });

  it('asks for a type whose query is refused in its parts, and counts what is refused there', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('CustomField', 'CustomField', 3)];
    const dependencies = mockDependencies(rows);
    dependencies.limit = CUT;
    mock.dependencies = dependencies;
    // The org refuses the query for all rows of the type, as it does when that query takes it too long.
    dependencies.refuse = (soql) =>
      soql.endsWith("MetadataComponentType = 'ApexClass'") ? 'QUERY_TIMEOUT' : undefined;
    const inParts = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(inParts).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, code: null });
    expect(pairs(inParts)).toEqual(pairsOf(rows));
    expect(dependencies.queries).toContain(
      `${dependencies.queries[0] ?? ''} WHERE MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField'`,
    );

    // It refuses every query about the type. The rows of the pair are left to the rest, and with no pair
    // answered the rest is the query for the whole type, which failed: that is counted once. The other types
    // are read.
    dependencies.queries.length = 0;
    dependencies.refuse = (soql) =>
      soql.includes("MetadataComponentType = 'ApexClass'") ? 'UNKNOWN_EXCEPTION' : undefined;
    const refused = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(refused).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(dependencies.queries.filter((soql) => soql.endsWith("MetadataComponentType = 'ApexClass'"))).toHaveLength(1);
    expect(refused.rows.filter((row) => row.from.type === 'CustomField')).toHaveLength(3);

    // Without a row, no part of the type is known, and the query that failed is not asked a second time.
    dependencies.queries.length = 0;
    dependencies.refuse = (soql) =>
      !soql.includes(' WHERE ') || soql.includes("MetadataComponentType = 'ApexClass'")
        ? 'UNKNOWN_EXCEPTION'
        : undefined;
    const blind = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(blind).toMatchObject({ state: 'partial', failed: 1 });
    expect(dependencies.queries.filter((soql) => soql.includes("MetadataComponentType = 'ApexClass'"))).toHaveLength(1);
  });

  it('asks for a type whose query fails per group of its components, where no row of it is known', async () => {
    const rows = [...rowsOf('ApexPage', 'ApexClass', 5), ...rowsOf('ApexClass', 'CustomField', 3)];
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    // The org fails the query for every row and the query for all rows of the pages, as a large org failed the
    // second with UNKNOWN_EXCEPTION (decision record 0192). It answers the queries for groups of pages.
    const whole = "MetadataComponentType = 'ApexPage'";
    dependencies.refuse = (soql) =>
      !soql.includes(' WHERE ') || soql.endsWith(whole) ? 'UNKNOWN_EXCEPTION' : undefined;
    const ids = idsIn(rows, 'ApexPage');
    // Only the pages are listed with ids, so that no other type is asked for per component.
    const idsOfType = (type: string): string[] => (type === 'ApexPage' ? ids : []);
    const where = (): string[] => dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    const inGroups = (): string[] => where().filter((one) => one.startsWith(`${whole} AND MetadataComponentId IN (`));
    const notListed = (): string[] =>
      where().filter((one) => one.startsWith(`${whole} AND MetadataComponentId NOT IN (`));
    const reading = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 8 }, idsOfType });
    // One query asks for the pages the org did not list, and the reading is whole.
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, unproven: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    expect(where().filter((one) => one === whole)).toHaveLength(1);
    expect(inGroups()).toHaveLength(1);
    expect(notListed()).toHaveLength(1);
    expect(reading.scope.wholeTypes).toContain('ApexPage');
    expect(reading.scope.unproven).toEqual([]);

    // More pages than one query can name: each group is answered, and nothing shows that a page the org did not list
    // has no rows, which the reading says. No query asks for them.
    dependencies.queries.length = 0;
    const groups = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 2 }, idsOfType });
    expect(groups).toMatchObject({ state: 'partial', cutOff: 0, failed: 0, unproven: 1 });
    expect(pairs(groups)).toEqual(pairsOf(rows));
    expect(inGroups()).toHaveLength(3);
    expect(notListed()).toEqual([]);
    expect(groups.cuts.map((one) => [one.why, one.query.from])).toEqual([['unproven', 'ApexPage']]);
    expect(groups.scope.wholeTypes).toContain('ApexPage');
    expect(groups.scope.unproven).toEqual(['ApexPage']);

    // The org fails the groups as well. Before a group is answered, the group after the first that fails and the halves
    // of the groups that fail are asked, and after five that fail the org is taken to refuse every group: one query
    // counts as failed, that of the first group (decision record 0203).
    dependencies.queries.length = 0;
    dependencies.refuse = (soql) =>
      !soql.includes(' WHERE ') || soql.includes(whole) ? 'UNKNOWN_EXCEPTION' : undefined;
    const refused = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 2 }, idsOfType });
    expect(refused).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(refused.rows.filter((row) => row.from.type === 'ApexPage')).toEqual([]);
    expect(refused.rows.filter((row) => row.from.type === 'ApexClass')).toHaveLength(3);
    // The first group of two pages, the group after it, then each page of the first alone and the first of the second.
    expect(inGroups().map((one) => one.split("', '").length)).toEqual([2, 2, 1, 1, 1]);
    expect(refused.cuts.map((one) => [one.why, one.query.from, one.query.components, one.code])).toEqual([
      ['failed', 'ApexPage', 2, 'UNKNOWN_EXCEPTION'],
    ]);
    expect(refused.scope.wholeTypes).not.toContain('ApexPage');

    // Without the ids of the pages there is no other way to ask, and the query that failed counts as before.
    dependencies.queries.length = 0;
    const blind = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 8 } });
    expect(blind).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(dependencies.queries.filter((soql) => soql.includes(whole))).toHaveLength(1);
    expect(blind.scope.wholeTypes).not.toContain('ApexPage');
  });

  it('asks for the halves of a group whose query fails, down to the page the org fails on', async () => {
    // A large org failed the query of its pages and that of the first group of them (decision record 0203). One page
    // can make the org fail every query that names it: the halves of a group that fails find it, and only it is in
    // doubt.
    const pages = rowsOf('ApexPage', 'ApexClass', 8);
    const rows = [...pages, ...rowsOf('ApexClass', 'CustomField', 3)];
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    const whole = "MetadataComponentType = 'ApexPage'";
    const ids = idsIn(rows, 'ApexPage').sort();
    const id = (at: number): string => ids[at] ?? '';
    /** The org fails the query for every row, that of the pages, and that of each group that names a page of `bad`. */
    const failing = (...bad: number[]): void => {
      dependencies.queries.length = 0;
      dependencies.refuse = (soql) =>
        !soql.includes(' WHERE ') ||
        soql.endsWith(whole) ||
        (soql.includes('MetadataComponentId IN (') && bad.some((at) => soql.includes(`'${id(at)}'`)))
          ? 'UNKNOWN_EXCEPTION'
          : undefined;
    };
    /** The pages each query of a group names, by their places among the ids. */
    const asked = (): number[][] =>
      dependencies.queries
        .filter((soql) => soql.includes(`${whole} AND MetadataComponentId IN (`))
        .map((soql) => ids.flatMap((one, at) => (soql.includes(`'${one}'`) ? [at] : [])));
    const without = (...bad: number[]): string[] =>
      pairsOf(rows.filter((row) => !bad.some((at) => row['MetadataComponentId'] === id(at))));
    const failedOf = (reading: DependencyReading): unknown[][] =>
      reading.cuts.filter((one) => one.why === 'failed').map((one) => [one.query.components, one.code]);
    const four = (type: string): string[] => (type === 'ApexPage' ? ids.slice(0, 4) : []);
    const every = (type: string): string[] => (type === 'ApexPage' ? ids : []);

    // The first group fails, and so does its first half: the second half is answered first, which shows that the org
    // answers a group of the pages, and then each page of the first half alone.
    failing(1);
    const first = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 4 }, idsOfType: four });
    expect(first).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, unproven: 0, code: 'UNKNOWN_EXCEPTION' });
    // The pages the org did not list come with the query for them.
    expect(pairs(first)).toEqual(without(1));
    expect(asked()).toEqual([[0, 1, 2, 3], [0, 1], [2, 3], [0], [1]]);
    expect(failedOf(first)).toEqual([[1, 'UNKNOWN_EXCEPTION']]);
    expect(first.scope.doubtful).toEqual([id(1).slice(0, 15)]);
    expect(first.scope.wholeTypes).toContain('ApexPage');

    // Once a group was answered, a group that fails is halved at once.
    failing(6);
    const later = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 4 }, idsOfType: every });
    expect(later).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, unproven: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(pairs(later)).toEqual(without(6));
    expect(asked()).toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [4, 5], [6, 7], [6], [7]]);
    expect(later.scope.doubtful).toEqual([id(6).slice(0, 15)]);

    // A page in each half of the first group: both halves fail, and the pages alone show which.
    failing(0, 3);
    const both = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 4 }, idsOfType: four });
    expect(both).toMatchObject({ state: 'partial', failed: 2, unproven: 0 });
    expect(pairs(both)).toEqual(without(0, 3));
    expect(asked()).toEqual([[0, 1, 2, 3], [0, 1], [2, 3], [0], [1], [2], [3]]);
    expect(both.scope.doubtful).toEqual([id(0), id(3)].map((one) => one.slice(0, 15)).sort());

    // Three pages of the first group make the org fail: the group after it is asked second, and once it is answered
    // the halves of the first find the three.
    failing(0, 1, 3);
    const three = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 4 }, idsOfType: every });
    expect(three).toMatchObject({ state: 'partial', failed: 3, unproven: 1 });
    expect(pairs(three)).toEqual(without(0, 1, 3));
    expect(asked()).toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [0, 1], [0], [1], [2, 3], [2], [3]]);
    expect(three.scope.doubtful).toEqual([0, 1, 3].map((at) => id(at).slice(0, 15)).sort());

    // After `failedAlone` pages that failed alone, a group that fails is counted as failed, as a whole.
    failing(5, 6);
    const capped = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 4, failedAlone: 1 }, idsOfType: every });
    expect(capped).toMatchObject({ state: 'partial', failed: 2, unproven: 1 });
    expect(pairs(capped)).toEqual(without(5, 6, 7));
    expect(asked()).toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [4, 5], [4], [5], [6, 7]]);
    expect(failedOf(capped)).toEqual([
      [1, 'UNKNOWN_EXCEPTION'],
      [2, 'UNKNOWN_EXCEPTION'],
    ]);
    expect(capped.scope.doubtful).toEqual([5, 6, 7].map((at) => id(at).slice(0, 15)).sort());
    expect(capped.scope.wholeTypes).toContain('ApexPage');

    // Where no group is left before a fifth fails, and none was answered, the part is given up as well. With
    // `failedAtStart` 1, the first group that fails gives it up, as record 0192 did.
    failing(0, 1);
    const two = await read({
      limits: { rowsPerQuery: 50, idsPerQuery: 2 },
      idsOfType: (type) => (type === 'ApexPage' ? ids.slice(0, 2) : []),
    });
    expect(two).toMatchObject({ state: 'partial', failed: 1, unproven: 0 });
    expect(asked()).toEqual([[0, 1], [0], [1]]);
    expect(failedOf(two)).toEqual([[2, 'UNKNOWN_EXCEPTION']]);
    expect(two.scope.wholeTypes).not.toContain('ApexPage');
    failing(1);
    const once = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 4, failedAtStart: 1 }, idsOfType: every });
    expect(once).toMatchObject({ state: 'partial', failed: 1 });
    expect(asked()).toEqual([[0, 1, 2, 3]]);
    expect(rowsFrom(once, 'ApexPage')).toBe(0);
    expect(once.scope.wholeTypes).not.toContain('ApexPage');
  });

  it('does not halve a group whose query runs out of time', async () => {
    // The queries on the way down to a page that takes too long would run out of time in a row, and the third would
    // end the reading. So such a group counts as failed, as a whole, and the reading goes on (decision record 0203).
    const rows = [...rowsOf('ApexPage', 'ApexClass', 8), ...rowsOf('Layout', 'CustomField', 2)];
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    const whole = "MetadataComponentType = 'ApexPage'";
    dependencies.refuse = (soql) =>
      !soql.includes(' WHERE ') || soql.endsWith(whole) ? 'UNKNOWN_EXCEPTION' : undefined;
    const ids = idsIn(rows, 'ApexPage').sort();
    let slow = ids[6] ?? '';
    mock.intercept = (request) => {
      const soql = request.query.get('q') ?? '';
      return request.path.endsWith('/tooling/query') &&
        soql.includes('MetadataComponentId IN (') &&
        soql.includes(`'${slow}'`)
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }), halfway: 'stall' }
        : undefined;
    };
    const options = {
      limits: { rowsPerQuery: 50, idsPerQuery: 4, requestMs: 300, repeats: 1 },
      idsOfType: (type: string): string[] => (type === 'ApexPage' ? ids : []),
    };
    const groups = (): string[] =>
      dependencies.queries.filter((soql) => soql.includes(`${whole} AND MetadataComponentId IN (`));
    const later = await read(options);
    // The code of a reading is that of the first query that failed, the query of the pages.
    expect(later).toMatchObject({ state: 'partial', failed: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(
      later.cuts.filter((one) => one.why !== 'unproven').map((one) => [one.why, one.query.components, one.code]),
    ).toEqual([['failed', 4, 'TIMEOUT']]);
    expect(groups()).toHaveLength(1);
    expect(rowsFrom(later, 'ApexPage')).toBe(4);
    // The reading goes on to the types after the pages.
    expect(rowsFrom(later, 'Layout')).toBe(2);

    // Before a group is answered, a group that runs out of time gives the part up, with one query counted as failed.
    dependencies.queries.length = 0;
    slow = ids[1] ?? '';
    const first = await read(options);
    expect(first).toMatchObject({ state: 'partial', failed: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(first.cuts.map((one) => [one.why, one.query.components, one.code])).toEqual([['failed', 4, 'TIMEOUT']]);
    expect(rowsFrom(first, 'ApexPage')).toBe(0);
    expect(rowsFrom(first, 'Layout')).toBe(2);
    expect(first.scope.wholeTypes).not.toContain('ApexPage');
  });

  it('holds the known rows of a part against its groups also where a page of it failed alone', async () => {
    // The query for every row gives the rows of the pages, and the org refuses the query of the pages. One page makes
    // it fail every group that names it, and the groups leave out the row of another page: the org does not read the
    // condition of the ids as it is meant, and the pages are in doubt (decision record 0203).
    const rows = [...rowsOf('ApexPage', 'ApexClass', 4), ...rowsOf('ApexClass', 'CustomField', 2)];
    const whole = "MetadataComponentType = 'ApexPage'";
    const bad = rows.find((row) => row['MetadataComponentName'] === 'ApexPage_3')?.['MetadataComponentId'] ?? '';
    const dependencies = dropping(
      mockDependencies(rows),
      (soql) => soql.includes('MetadataComponentId IN ('),
      'ApexPage_0',
    );
    dependencies.refuse = (soql) =>
      soql.endsWith(whole) || soql.endsWith(`${whole} AND RefMetadataComponentType = 'ApexClass'`)
        ? 'INVALID_TYPE_FOR_OPERATION'
        : soql.includes('MetadataComponentId IN (') && soql.includes(`'${bad}'`)
          ? 'UNKNOWN_EXCEPTION'
          : undefined;
    mock.dependencies = dependencies;
    const ids = idsIn(rows, 'ApexPage');
    const reading = await read({
      limits: { rowsPerQuery: 50, idsPerQuery: 2 },
      idsOfType: (type) => (type === 'ApexPage' ? ids : []),
    });
    expect(reading).toMatchObject({ state: 'partial', disagreed: 1, failed: 1 });
    // Only the row of the page that came without it counts as lacking: the page that failed explains its own.
    expect(reading.cuts.filter((one) => one.why === 'not-again').map((one) => [one.query.from, one.lacking])).toEqual([
      ['ApexPage', 1],
    ]);
    expect(reading.scope.wholeTypes).not.toContain('ApexPage');
  });

  it('asks for a failed type per group only once the org answered a query', async () => {
    // The org refuses the query for every row and every query of the classes, the first type the reading asks
    // for. Their groups would be the third refusal in a row from the start, which ends the reading: so none is
    // asked, the classes count as failed, and the reading goes on to the pages, which the org answers.
    const classes = rowsOf('ApexClass', 'CustomField', 3);
    const rows = [...classes, ...rowsOf('ApexPage', 'ApexClass', 2)];
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    const ofClasses = "MetadataComponentType = 'ApexClass'";
    dependencies.refuse = (soql) =>
      !soql.includes(' WHERE ') || soql.includes(ofClasses) ? 'UNKNOWN_EXCEPTION' : undefined;
    const ids = idsIn(classes, 'ApexClass');
    const reading = await read({
      limits: { rowsPerQuery: 50, idsPerQuery: 8 },
      idsOfType: (type) => (type === 'ApexClass' ? ids : []),
    });
    expect(reading).toMatchObject({ state: 'partial', cutOff: 0, failed: 1, code: 'UNKNOWN_EXCEPTION' });
    expect(rowsFrom(reading, 'ApexPage')).toBe(2);
    expect(rowsFrom(reading, 'ApexClass')).toBe(0);
    expect(dependencies.queries.filter((soql) => soql.includes(`${ofClasses} AND MetadataComponentId`))).toEqual([]);
    expect(reading.cuts.map((one) => [one.why, one.query.from])).toEqual([['failed', 'ApexClass']]);
  });

  it('asks for a failed type per group where the org refuses each type of target its rows show by name', async () => {
    // The query for every row gives the rows of the pages, which show one type of target. The org refuses the
    // query of the pages and that of the pair of types as it is written, so the rest would be the query of the
    // pages again: their groups are asked for, and the rows known of the pages have to come again with them.
    const rows = [...rowsOf('ApexPage', 'ApexClass', 4), ...rowsOf('ApexClass', 'CustomField', 2)];
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    const whole = "MetadataComponentType = 'ApexPage'";
    dependencies.refuse = (soql) =>
      soql.endsWith(whole) || soql.endsWith(`${whole} AND RefMetadataComponentType = 'ApexClass'`)
        ? 'INVALID_TYPE_FOR_OPERATION'
        : undefined;
    const ids = idsIn(rows, 'ApexPage');
    const idsOfType = (type: string): string[] => (type === 'ApexPage' ? ids : []);
    const groupsOf = (org: MockDependencies): string[] =>
      org.queries.filter((soql) => soql.includes(`${whole} AND MetadataComponentId IN (`));
    const reading = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 8 }, idsOfType });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    expect(groupsOf(dependencies)).toHaveLength(1);
    expect(reading.scope.wholeTypes).toContain('ApexPage');

    // The groups do not give a known row of the pages again: the org does not read the condition of the ids as it
    // is meant, and the pages are in doubt.
    const lacking = dropping(mockDependencies(rows), (soql) => soql.includes('MetadataComponentId IN ('), 'ApexPage_0');
    lacking.refuse = dependencies.refuse;
    mock.dependencies = lacking;
    const doubted = await read({ limits: { rowsPerQuery: 50, idsPerQuery: 8 }, idsOfType });
    expect(doubted).toMatchObject({ state: 'partial', disagreed: 1 });
    expect(doubted.cuts.map((one) => [one.why, one.query.from])).toEqual([['not-again', 'ApexPage']]);
    expect(doubted.scope.wholeTypes).not.toContain('ApexPage');
  });

  it('holds a failed type in doubt where its groups give no row and none of it is known', async () => {
    // The org lists more pages than one query names, fails the query of the pages, and answers each group with no
    // row. Nothing shows that the ids are those the API uses, so no refresh may take the pages as whole.
    const rows = rowsOf('ApexClass', 'CustomField', 3);
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    const whole = "MetadataComponentType = 'ApexPage'";
    dependencies.refuse = (soql) =>
      !soql.includes(' WHERE ') || soql.endsWith(whole) ? 'UNKNOWN_EXCEPTION' : undefined;
    const ids = idsIn(rowsOf('ApexPage', 'ApexClass', 5), 'ApexPage');
    const reading = await read({
      limits: { rowsPerQuery: 50, idsPerQuery: 2 },
      idsOfType: (type) => (type === 'ApexPage' ? ids : []),
    });
    expect(reading).toMatchObject({ state: 'partial', cutOff: 0, failed: 0, unproven: 1 });
    expect(rowsFrom(reading, 'ApexPage')).toBe(0);
    expect(reading.scope.unproven).toEqual(['ApexPage']);
    expect(reading.scope.wholeTypes).not.toContain('ApexPage');
    expect(reading.scope.wholeTypes).toContain('ApexClass');
  });

  it('counts answers that do not agree also where a query failed, and where the reading stopped', async () => {
    // The query of one pair of types takes the org too long, which is counted. And the rest gave a row of a
    // lookup filter that the query of the lookup filters does not give again, which is counted beside it.
    const rows = [
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('ApexClass', 'CustomLabel', 3),
      ...rowsOf('LookupFilter', 'CustomField', 2),
    ];
    const dependencies = dropping(
      mockDependencies(rows),
      (soql) => soql.endsWith("MetadataComponentType = 'LookupFilter'"),
      'LookupFilter_0',
    );
    dependencies.limit = CUT;
    dependencies.refuse = (soql) =>
      soql.includes("RefMetadataComponentType = 'CustomLabel'") ? 'QUERY_TIMEOUT' : undefined;
    mock.dependencies = dependencies;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({ state: 'partial', cutOff: 1, disagreed: 1, failed: 1, code: 'QUERY_TIMEOUT' });
    // In the order the reading met them: the query that failed as it was asked, the one that lacks a row at the end.
    expect(reading.cuts).toEqual([
      {
        why: 'failed',
        query: query({ from: 'ApexClass', to: 'CustomLabel' }),
        rows: 0,
        total: 0,
        lacking: 0,
        code: 'QUERY_TIMEOUT',
      },
      { why: 'lacking', query: query({ from: 'LookupFilter' }), rows: 1, total: 1, lacking: 1, code: null },
    ]);

    // The reading stops at its limit of requests. Before that, the query of the classes did not give a row
    // again that the first answer gave.
    const few = rowsOf('ApexClass', 'CustomField', 4);
    mock.dependencies = dropping(mockDependencies(few), (soql) => soql.includes(' WHERE '), 'ApexClass_0');
    const stopped = await read({ limits: { requestsInAll: 4 } });
    expect(stopped).toMatchObject({
      state: 'partial',
      requests: 4,
      cutOff: 1,
      disagreed: 1,
      failed: 1,
      code: 'REQUESTS_USED_UP',
      // Requests that are used up are so for a reading after the descriptions as well.
      stopped: { why: 'other', code: 'REQUESTS_USED_UP', query: query({ from: 'ApexTrigger' }) },
    });
    // The types it asks for by name from the one it stopped at, in their order (decision record 0212).
    expect(stopped.stopped?.notAsked.slice(0, 3)).toEqual(['ApexTrigger', 'AuraDefinitionBundle', 'CustomField']);
    expect(stopped.stopped?.notAsked).not.toContain('ApexClass');
    // The query it stopped at comes first: the answers are held against each other when the reading has ended.
    expect(stopped.cuts).toEqual([
      {
        why: 'stopped',
        query: query({ from: 'ApexTrigger' }),
        rows: 0,
        total: 0,
        lacking: 0,
        code: 'REQUESTS_USED_UP',
      },
      { why: 'lacking', query: query({ from: 'ApexClass' }), rows: 3, total: 3, lacking: 1, code: null },
    ]);
    expect(stopped.rows).toHaveLength(4);
  });

  it('stops without failing when the org no longer accepts the session', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('CustomField', 'CustomField', 3)];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    let answered = 0;
    mock.intercept = (request) => {
      if (!request.path.endsWith('/tooling/query')) return undefined;
      answered += 1;
      if (answered === 3) mock.sessions.clear();
      return undefined;
    };
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({
      state: 'partial',
      code: 'INVALID_SESSION_ID',
      stopped: { why: 'other', code: 'INVALID_SESSION_ID' },
    });
    expect(reading.failed).toBeGreaterThan(0);
    // No query after the one that was refused for the session.
    expect(mock.dependencies.queries).toHaveLength(2);
  });

  it('stops without failing when the org does not answer', async () => {
    mock.dependencies = mockDependencies(rowsOf('ApexClass', 'CustomField', 4));
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query')
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }), halfway: 'stall' }
        : undefined;
    const reading = await read({ limits: { requestMs: 300, repeats: 1 } });
    // A query that took too long is not asked again. After three of them in a row the reading stops: the
    // query for everything, whose parts were to follow, and two queries for a type.
    expect(reading).toEqual({
      rows: [],
      disagreed: 0,
      state: 'none',
      requests: 3,
      cutOff: 0,
      failed: 2,
      unproven: 0,
      code: 'TIMEOUT',
      // The query for the classes failed, and the reading stopped before the next type.
      scope: { wholeTypes: [], doubtful: [], unproven: [] },
      kept: 0,
      cuts: [
        { why: 'failed', query: query({ from: 'ApexClass' }), rows: 0, total: 0, lacking: 0, code: 'TIMEOUT' },
        { why: 'stopped', query: query({ from: 'ApexComponent' }), rows: 0, total: 0, lacking: 0, code: 'TIMEOUT' },
      ],
      notAsWritten: [],
      // A snapshot reads it again after the descriptions (decision record 0212). The classes were asked for to the
      // end, as far as they could be.
      stopped: {
        why: 'unreachable',
        code: 'TIMEOUT',
        query: query({ from: 'ApexComponent' }),
        notAsked: [
          'ApexComponent',
          'ApexPage',
          'ApexTrigger',
          'AuraDefinitionBundle',
          'CustomField',
          'CustomObject',
          'EmailTemplate',
          'FlexiPage',
          'Flow',
          'Layout',
          'LightningComponentBundle',
          'QuickAction',
          'ValidationRule',
          'WebLink',
          'WorkflowFieldUpdate',
          'WorkflowRule',
        ],
      },
    });
  });

  it('names the types it did not ask for where it stops at the first query or at the rest of the types', async () => {
    mock.dependencies = mockDependencies(rowsOf('ApexClass', 'CustomField', 4));
    const cut = { status: 200, body: '{"records": [', halfway: 'cut' } as const;
    // A connection that is cut stops the reading at once, after its repetition (decision record 0212). Before the first
    // answer, the types it would ask for by name are those it always asks for and those of the rows it keeps.
    mock.intercept = (request) => (request.path.endsWith('/tooling/query') ? cut : undefined);
    const keep: KeptDependencies = {
      rows: [],
      components: [],
      types: new Map([['StaticResource', { ask: [], keep: [] }]]),
    };
    const first = await read({ keep });
    expect(first).toMatchObject({ state: 'none', requests: 2, failed: 1 });
    expect(first.stopped).toEqual({
      why: 'unreachable',
      code: 'UND_ERR_SOCKET',
      query: query(),
      notAsked: [
        'ApexClass',
        'ApexComponent',
        'ApexPage',
        'ApexTrigger',
        'AuraDefinitionBundle',
        'CustomField',
        'CustomObject',
        'EmailTemplate',
        'FlexiPage',
        'Flow',
        'Layout',
        'LightningComponentBundle',
        'QuickAction',
        'StaticResource',
        'ValidationRule',
        'WebLink',
        'WorkflowFieldUpdate',
        'WorkflowRule',
      ],
    });

    // At the rest of the types, every type it asks for by name was asked for to the end.
    mock.intercept = (request) => ((request.query.get('q') ?? '').includes(' NOT IN (') ? cut : undefined);
    const rest = await read();
    expect(rest).toMatchObject({ state: 'partial', failed: 1, stopped: { why: 'unreachable', notAsked: [] } });
    expect(rest.stopped?.query).toMatchObject({ from: null, to: null });
    expect(rest.stopped?.query.notFrom).toBeGreaterThan(0);
    expect(pairs(rest)).toEqual(pairsOf(rowsOf('ApexClass', 'CustomField', 4)));
  });

  it('goes on with the parts when the query for everything takes too long', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 4), ...rowsOf('CustomField', 'CustomField', 3)];
    const dependencies = mockDependencies(rows);
    mock.dependencies = dependencies;
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query') && !(request.query.get('q') ?? '').includes(' WHERE ')
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }), halfway: 'stall' }
        : undefined;
    const reading = await read({ limits: { requestMs: 300 } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0, code: null });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    // The query that took too long was sent once.
    expect(mock.requests.filter((request) => !(request.query.get('q') ?? '').includes(' WHERE '))).toHaveLength(1);
  });

  it('stops at its limit of requests, and says that rows are missing', async () => {
    const rows = [...rowsOf('ApexClass', 'CustomField', 12, 2), ...rowsOf('CustomField', 'CustomField', 7)];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const reading = await read({ limits: { rowsPerQuery: LIMIT, requestsInAll: 4 } });
    expect(reading).toMatchObject({ state: 'partial', requests: 4, code: 'REQUESTS_USED_UP' });
    expect(reading.failed).toBeGreaterThan(0);
    expect(reading.rows.length).toBeLessThan(rows.length);
    expect(mock.requests).toHaveLength(4);
  });

  it('follows an answer over its pages, and says so when it does not end', async () => {
    const rows = rowsOf('ApexClass', 'CustomField', 4);
    const page = (records: MockDependencyRow[], next: string | null): { status: number; body: string } => ({
      status: 200,
      body: JSON.stringify({ done: next === null, ...(next === null ? {} : { nextRecordsUrl: next }), records }),
    });
    mock.intercept = (request) => {
      if (request.path.endsWith('/tooling/query')) {
        return page(rows.slice(0, 2), '/services/data/v66.0/tooling/query/01gxx-2');
      }
      if (request.path.endsWith('/01gxx-2')) return page(rows.slice(2), null);
      return undefined;
    };
    const reading = await read();
    expect(reading).toMatchObject({ state: 'whole' });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    // Every query was answered in two pages, and the second page of each was asked for.
    const firstPages = mock.requests.filter((request) => request.path.endsWith('/tooling/query')).length;
    expect(firstPages).toBeGreaterThan(1);
    expect(reading.requests).toBe(2 * firstPages);

    // An answer that says neither that it is done nor where it goes on.
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query')
        ? { status: 200, body: JSON.stringify({ done: false, records: rows.slice(0, 1) }) }
        : undefined;
    const open = await read();
    // The org gave a row and not the rest: that is something, and not all of it.
    expect(open).toMatchObject({ state: 'partial', code: 'NOT_DONE' });
    expect(open.rows).toHaveLength(1);

    // An answer that never ends is given up after the pages the limits allow.
    mock.intercept = (request) =>
      request.path.includes('/tooling/query')
        ? page(rows.slice(0, 1), '/services/data/v66.0/tooling/query/again')
        : undefined;
    expect(await read({ limits: { pages: 3 } })).toMatchObject({ state: 'partial', code: 'PAGES_LEFT' });

    // An answer that goes on somewhere else is not followed there: only the same query of the Tooling API is.
    for (const elsewhere of [
      '/services/data/v66.0/query?q=SELECT+Id+FROM+Account',
      '/services/data/v66.0/tooling/query?q=SELECT+Id+FROM+ApexClass',
      '/services/data/v65.0/tooling/query/01gxx-2',
      'https://elsewhere.example/services/data/v66.0/tooling/query/01gxx-2',
    ]) {
      mock.intercept = (request) =>
        request.path.endsWith('/tooling/query') ? page(rows.slice(0, 1), elsewhere) : undefined;
      mock.requests.length = 0;
      expect(await read(), elsewhere).toMatchObject({ code: 'NOT_DONE' });
      expect(new Set(mock.asked()), elsewhere).toEqual(new Set(['GET /services/data/v66.0/tooling/query']));
    }
  });

  it('asks one query of the versions of the flows, and one of every version, and names the other versions', async () => {
    mock.dependencies = mockDependencies([]);
    mock.dependencies.flowDefinitions = DEFINITIONS;
    mock.dependencies.flows = EVERY_VERSION;
    const whole = { state: 'whole', code: null };
    expect(await readVersions()).toEqual({
      state: 'whole',
      flows: WITH_OTHERS,
      requests: 2,
      code: null,
      versions: whole,
    });
    expect(mock.dependencies.queries).toEqual([
      `SELECT Id, DeveloperName, NamespacePrefix, ActiveVersionId, LatestVersionId FROM ${FLOW_VERSION_OBJECT}`,
      `SELECT Id, DefinitionId FROM ${EVERY_VERSION_OBJECT}`,
    ]);
    expect(FLOW_VERSION_OBJECT).toBe('FlowDefinition');
    expect(EVERY_VERSION_OBJECT).toBe('Flow');
    expect(new Set(mock.asked())).toEqual(new Set(['GET /services/data/v66.0/tooling/query']));
    // An org whose flows have one version each names no other one.
    mock.dependencies.flows = [];
    expect(await readVersions()).toEqual({ state: 'whole', flows: VERSIONS, requests: 2, code: null, versions: whole });
    // An org without flows names none, and is not asked for their versions.
    mock.dependencies.queries.length = 0;
    mock.dependencies.flowDefinitions = [];
    mock.dependencies.flows = EVERY_VERSION;
    expect(await readVersions()).toEqual({
      state: 'whole',
      flows: [],
      requests: 1,
      code: null,
      versions: { state: 'none', code: null },
    });
    expect(mock.dependencies.queries).toHaveLength(1);
  });

  it('follows the versions of the flows over their pages, and keeps what came where the answer breaks off', async () => {
    const page = (records: unknown[], next: string | null): { status: number; body: string } => ({
      status: 200,
      body: JSON.stringify({ done: next === null, ...(next === null ? {} : { nextRecordsUrl: next }), records }),
    });
    const ofFlow = (request: { readonly query: URLSearchParams }): boolean =>
      (request.query.get('q') ?? '').endsWith(`FROM ${EVERY_VERSION_OBJECT}`);
    mock.intercept = (request) => {
      if (request.path.endsWith('/tooling/query')) {
        return ofFlow(request)
          ? page(EVERY_VERSION.slice(0, 3), '/services/data/v66.0/tooling/query/01gxx-4')
          : page(DEFINITIONS.slice(0, 2), '/services/data/v66.0/tooling/query/01gxx-2');
      }
      if (request.path.endsWith('/01gxx-2')) return page(DEFINITIONS.slice(2), null);
      if (request.path.endsWith('/01gxx-4')) return page(EVERY_VERSION.slice(3), null);
      return undefined;
    };
    const whole = { state: 'whole', code: null };
    expect(await readVersions()).toEqual({
      state: 'whole',
      flows: WITH_OTHERS,
      requests: 4,
      code: null,
      versions: whole,
    });
    // The limit of requests is reached after the first page: what it named is right all the same, and the versions
    // are not asked for.
    expect(await readVersions({ requestsInAll: 1 })).toEqual({
      state: 'partial',
      flows: [VERSIONS[0], VERSIONS[3]],
      requests: 1,
      code: 'REQUESTS_USED_UP',
      versions: { state: 'none', code: 'REQUESTS_USED_UP' },
    });
    // It is reached after the first page of the versions: the other versions on it are kept.
    expect(await readVersions({ requestsInAll: 3 })).toEqual({
      state: 'whole',
      flows: [{ ...VERSIONS[0], others: ['301xx0000000006AAA'] }, ...VERSIONS.slice(1)],
      requests: 3,
      code: null,
      versions: { state: 'partial', code: 'REQUESTS_USED_UP' },
    });
    expect(await readVersions({ pages: 1 })).toMatchObject({
      state: 'partial',
      requests: 2,
      code: 'PAGES_LEFT',
      versions: { state: 'partial', code: 'PAGES_LEFT' },
    });
    // An answer that is not done and does not say where it goes on, or goes on somewhere else.
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query') && !ofFlow(request)
        ? page(DEFINITIONS.slice(0, 1), '/services/data/v66.0/query?q=SELECT+Id+FROM+Account')
        : undefined;
    mock.dependencies = mockDependencies([]);
    expect(await readVersions()).toEqual({
      state: 'partial',
      flows: [VERSIONS[0]],
      requests: 2,
      code: 'NOT_DONE',
      versions: whole,
    });
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query') && ofFlow(request)
        ? page(EVERY_VERSION.slice(0, 3), '/services/data/v66.0/query?q=SELECT+Id+FROM+Account')
        : undefined;
    mock.dependencies.flowDefinitions = DEFINITIONS;
    expect(await readVersions()).toEqual({
      state: 'whole',
      flows: [{ ...VERSIONS[0], others: ['301xx0000000006AAA'] }, ...VERSIONS.slice(1)],
      requests: 2,
      code: null,
      versions: { state: 'partial', code: 'NOT_DONE' },
    });
    expect(new Set(mock.asked())).toEqual(new Set(['GET /services/data/v66.0/tooling/query']));
  });

  it('gives a reading that says so when the org refuses the versions of its flows or does not answer', async () => {
    mock.dependencies = mockDependencies([]);
    mock.dependencies.refuse = (soql) => (soql.includes(FLOW_VERSION_OBJECT) ? 'INVALID_TYPE' : undefined);
    const notAsked = { state: 'none', code: null };
    expect(await readVersions()).toEqual({
      state: 'none',
      flows: [],
      requests: 1,
      code: 'INVALID_TYPE',
      versions: notAsked,
    });
    // An org that names its flows and refuses the query of every version: the active and the latest are known.
    mock.dependencies.flowDefinitions = DEFINITIONS;
    mock.dependencies.flows = EVERY_VERSION;
    mock.dependencies.refuse = (soql) => (soql.endsWith(`FROM ${EVERY_VERSION_OBJECT}`) ? 'INVALID_TYPE' : undefined);
    expect(await readVersions()).toEqual({
      state: 'whole',
      flows: VERSIONS,
      requests: 2,
      code: null,
      versions: { state: 'none', code: 'INVALID_TYPE' },
    });
    // A query that takes too long is not asked again.
    mock.dependencies.refuse = null;
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query')
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }), halfway: 'stall' }
        : undefined;
    expect(await readVersions({ requestMs: 300 })).toEqual({
      state: 'none',
      flows: [],
      requests: 1,
      code: 'TIMEOUT',
      versions: notAsked,
    });
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query') && (request.query.get('q') ?? '').endsWith(`FROM ${EVERY_VERSION_OBJECT}`)
        ? { status: 200, body: JSON.stringify({ done: true, records: [] }), halfway: 'stall' }
        : undefined;
    expect(await readVersions({ requestMs: 300 })).toEqual({
      state: 'whole',
      flows: VERSIONS,
      requests: 2,
      code: null,
      versions: { state: 'none', code: 'TIMEOUT' },
    });
    // Nor is one whose session the org no longer accepts.
    mock.intercept = null;
    await seedCliLogin({
      username: 'dev@example.com',
      orgId: ORG_ID,
      instanceUrl: mock.url,
      accessToken: 'the-session',
    });
    mock.sessions.add('the-session');
    const session = await connectToOrg(source, undefined, {});
    mock.sessions.clear();
    expect(await readFlowVersions(session, { limits: FAST })).toMatchObject({
      state: 'none',
      code: 'INVALID_SESSION_ID',
      versions: notAsked,
    });
  });

  it('asks a type near the limit by name only for the types of target its own rows show (issue 79)', async () => {
    // The first answer shows the rows of a layout to a flow first. Only other components refer to a flow, so the
    // classes, which are near the limit, are not asked for by the pair of the classes and the flows.
    const rows = [
      ...rowsOf('Layout', 'Flow', 2),
      ...rowsOf('ApexClass', 'CustomField', 4),
      ...rowsOf('ApexClass', 'CustomObject', 4),
    ];
    mock.dependencies = mockDependencies(rows);
    mock.dependencies.limit = CUT;
    const reading = await read({ limits: { rowsPerQuery: LIMIT } });
    expect(reading).toMatchObject({ state: 'whole', cutOff: 0, failed: 0 });
    expect(pairs(reading)).toEqual(pairsOf(rows));
    const where = mock.dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '');
    expect(where).toContain("MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField'");
    expect(where.filter((one) => one.includes("RefMetadataComponentType = 'Flow'"))).toEqual([]);
  });

  describe('with rows a refresh keeps (decision record 0179)', () => {
    // 12 classes, one row each to a field, and two layouts.
    const rows = [...rowsOf('ApexClass', 'CustomField', 12), ...rowsOf('Layout', 'CustomField', 2)];
    const ids = idsIn(rows, 'ApexClass');
    const keptIds = ids.slice(0, 10);
    const keptRows = rows.filter((row) => keptIds.includes(row['MetadataComponentId'] ?? '')).map(asRow);
    /** The first class kept that has rows, by its id: its rows are asked for again where the type is near the limit. */
    const witness = [...keptIds].sort()[0] ?? '';
    const keeping = (more: { rows?: DependencyRow[]; keep?: string[] } = {}): KeptDependencies => {
      const keep = more.keep ?? keptIds;
      return {
        rows: more.rows ?? keptRows,
        components: keep.map((id) => id.slice(0, 15)),
        types: new Map([['ApexClass', { ask: ids.filter((id) => !keep.includes(id)), keep }]]),
      };
    };
    const ofClasses = (): string[] =>
      (mock.dependencies?.queries ?? [])
        .filter((soql) => soql.includes("MetadataComponentType = 'ApexClass'"))
        .map((soql) => soql.split(' WHERE ')[1] ?? '');
    const inList = (list: readonly string[]): string =>
      [...list]
        .sort()
        .map((id) => `'${id}'`)
        .join(', ');

    it('asks for the type as a whole snapshot does, and holds the rows it keeps against the answer', async () => {
      mock.dependencies = mockDependencies(rows);
      const reading = await read({ keep: keeping() });
      expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0, kept: 10 });
      expect(pairs(reading)).toEqual(pairsOf(rows));
      // An answer that is not near the limit stands for every row of the type: nothing is asked for per component.
      expect(ofClasses()).toEqual(["MetadataComponentType = 'ApexClass'"]);
      expect(mock.dependencies.queries.map((soql) => soql.split(' WHERE ')[1] ?? '')).toContain(
        "MetadataComponentType = 'Layout'",
      );
      expect(reading.scope).toMatchObject({ doubtful: [], unproven: [] });
      expect(reading.scope.wholeTypes).toEqual(expect.arrayContaining(['ApexClass', 'Layout']));
    });

    it('asks near the limit for the components whose rows it does not keep, and for one it keeps', async () => {
      mock.dependencies = mockDependencies(rows);
      mock.dependencies.limit = CUT;
      const reading = await read({ limits: { rowsPerQuery: LIMIT }, keep: keeping() });
      expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, unproven: 0, kept: 10 });
      expect(pairs(reading)).toEqual(pairsOf(rows));
      // The answer for the type is near the limit. The groups name the two classes whose rows are not kept and the
      // first kept one that has rows, and the last query every class the org lists, for the rows of one it does not.
      expect(ofClasses()).toEqual([
        "MetadataComponentType = 'ApexClass'",
        `MetadataComponentType = 'ApexClass' AND MetadataComponentId IN (${inList([ids[10] ?? '', ids[11] ?? '', witness])})`,
        `MetadataComponentType = 'ApexClass' AND MetadataComponentId NOT IN (${inList(ids)})`,
      ]);
      expect(reading.scope).toMatchObject({ doubtful: [], unproven: [] });
      expect(reading.scope.wholeTypes).toContain('ApexClass');

      // Where the ids take more than one query, the rows of a class the org does not list may be missing.
      mock.dependencies.queries.length = 0;
      const unproven = await read({ limits: { rowsPerQuery: LIMIT, idsPerQuery: 1 }, keep: keeping() });
      expect(unproven).toMatchObject({ state: 'partial', cutOff: 0, disagreed: 0, failed: 0, unproven: 1, kept: 10 });
      expect(ofClasses()).toHaveLength(4);
      expect(ofClasses().filter((where) => where.includes('NOT IN'))).toEqual([]);
      expect(unproven.scope).toMatchObject({ doubtful: [], unproven: ['ApexClass'] });
    });

    it('holds the rows it keeps against the answers: a row the org no longer has, or one it has and they lack', async () => {
      mock.dependencies = mockDependencies(rows);
      // The first class kept a row to a field it no longer refers to, and the second lacks its row.
      const [first] = keptRows;
      if (first === undefined) throw new Error('The test keeps no row.');
      const stale: DependencyRow = { ...first, to: { ...first.to, id: '00Nxx0000000999AAA', name: 'Wick' } };
      const reading = await read({ keep: keeping({ rows: [stale, ...keptRows.slice(2)] }) });
      // The query for every row is whole, so it lacks the row the org no longer has, and gives the row the kept rows
      // lack. The query of the type lacks it too, which leaves the type in doubt, and the rows kept lack the rows the org
      // gives of the two classes, which are in doubt for the next refresh. Each answer is counted.
      expect(reading).toMatchObject({ state: 'partial', cutOff: 3, disagreed: 3, failed: 0, kept: 9 });
      // The rows kept are counted as one more answer, for the number of components they are of.
      expect(reading.cuts).toEqual([
        { why: 'lacking', query: query(), rows: 14, total: 14, lacking: 1, code: null },
        { why: 'lacking', query: query({ components: 10 }), rows: 9, total: 0, lacking: 2, code: null },
        { why: 'lacking', query: query({ from: 'ApexClass' }), rows: 12, total: 12, lacking: 1, code: null },
      ]);
      expect(reading.scope.doubtful).toEqual([keptIds[0], keptIds[1]].map((id) => (id ?? '').slice(0, 15)).sort());
      expect(reading.scope.wholeTypes).not.toContain('ApexClass');
    });

    it('leaves the type in doubt near the limit where the rows of the one it asks for again changed', async () => {
      mock.dependencies = mockDependencies(rows);
      mock.dependencies.limit = CUT;
      const ofWitness = keptRows.find((row) => row.from.id === witness);
      if (ofWitness === undefined) throw new Error('The test keeps no row of the class it asks for again.');
      const stale: DependencyRow = { ...ofWitness, to: { ...ofWitness.to, id: '00Nxx0000000999AAA', name: 'Wick' } };
      const reading = await read({
        limits: { rowsPerQuery: LIMIT },
        keep: keeping({ rows: [stale, ...keptRows.filter((row) => row !== ofWitness)] }),
      });
      // Its group lacks the stale row, so the groups say nothing, and it gives a row the rows kept lack.
      expect(reading).toMatchObject({ state: 'partial', cutOff: 2, disagreed: 2, failed: 0, kept: 10 });
      expect(reading.cuts).toEqual([
        { why: 'not-again', query: query({ from: 'ApexClass' }), rows: 3, total: 0, lacking: 1, code: null },
        { why: 'lacking', query: query({ components: 10 }), rows: 10, total: 0, lacking: 1, code: null },
      ]);
      expect(reading.scope.wholeTypes).not.toContain('ApexClass');
      expect(reading.scope.doubtful).toEqual([witness.slice(0, 15)]);
      expect(ofClasses().filter((where) => where.includes('NOT IN'))).toEqual([]);
    });

    it('asks for the type in pairs where no class it keeps has rows and the answer of the type gave none', async () => {
      mock.dependencies = mockDependencies(rows);
      // The org refuses the query of the type as it is written, and the classes kept are two the org lists without
      // rows.
      mock.dependencies.refuse = (soql) =>
        soql.endsWith("WHERE MetadataComponentType = 'ApexClass'") ? 'QUERY_TOO_COMPLICATED' : undefined;
      const empty = ['01pxx0000000001AAA', '01pxx0000000002AAA'];
      const reading = await read({
        keep: {
          rows: [],
          components: empty.map((id) => id.slice(0, 15)),
          types: new Map([['ApexClass', { ask: ids, keep: empty }]]),
        },
      });
      expect(reading).toMatchObject({ state: 'whole', cutOff: 0, disagreed: 0, failed: 0, kept: 0 });
      expect(pairs(reading)).toEqual(pairsOf(rows));
      expect(ofClasses()).toEqual([
        "MetadataComponentType = 'ApexClass'",
        "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType = 'CustomField'",
        "MetadataComponentType = 'ApexClass' AND RefMetadataComponentType NOT IN ('CustomField')",
      ]);
      expect(reading.scope.wholeTypes).toContain('ApexClass');
    });

    it('keeps nothing where the org answers no query, and its scope names nothing', async () => {
      mock.dependencies = mockDependencies(rows);
      mock.dependencies.refuse = () => 'INVALID_TYPE';
      const reading = await read({ keep: keeping() });
      expect(reading).toMatchObject({ state: 'none', rows: [], kept: null });
      expect(reading.scope).toEqual({ wholeTypes: [], doubtful: [], unproven: [] });

      // Nor where every answer breaks off after a page: the rows it gave stay, and the rows kept that it did not give
      // are dropped.
      const [given] = rows;
      if (given === undefined) throw new Error('The test has no row.');
      mock.intercept = (request) =>
        request.path.endsWith('/tooling/query')
          ? {
              status: 200,
              body: JSON.stringify({ done: false, totalSize: 1, records: [{ attributes: {}, ...given }] }),
            }
          : undefined;
      const broken = await read({ keep: keeping() });
      expect(broken).toMatchObject({ state: 'partial', kept: null });
      expect(pairs(broken)).toEqual(pairsOf([given]));
      expect(broken.scope).toEqual({ wholeTypes: [], doubtful: [], unproven: [] });
    });

    it('keeps no row where it was handed none', async () => {
      mock.dependencies = mockDependencies(rows);
      expect(await read()).toMatchObject({ state: 'whole', kept: 0 });
    });
  });

  it('never follows a redirect', async () => {
    mock.dependencies = mockDependencies(rowsOf('ApexClass', 'CustomField', 1));
    mock.intercept = (request) =>
      request.path.endsWith('/tooling/query')
        ? { status: 302, body: '', headers: { location: 'http://127.0.0.1:9/elsewhere' } }
        : undefined;
    expect(await read()).toMatchObject({ state: 'none', code: 'REDIRECT', rows: [] });
  });
});
