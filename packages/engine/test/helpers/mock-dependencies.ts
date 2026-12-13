/**
 * The Dependency API of a mock org: the rows of `MetadataComponentDependency`, and the queries of the Tooling
 * API that the engine asks for them. It also answers the one query of `FlowDefinition` that names the active and the
 * latest version of the flows (decision record 0067), and the one query of `Flow` that names every version (decision
 * record 0078).
 *
 * It answers the way the probe of the test org saw Salesforce answer (`docs/research/phase-1/real-org.md`):
 * a query gives at most `limit` rows and says that it is done, a field and a rule are named without their
 * object, a custom object without its ending, a standard object has the type `StandardEntity` and its name as
 * its id, and a record of a custom metadata type has the name of that type as its type. A query whose condition
 * on the type of the target names `StandardEntity` is refused with `INVALID_TYPE_FOR_OPERATION`, as run 11 on
 * the test org showed. A test can name rows that the org never hands out and that count against the limit all the
 * same (`hidden`), so that an answer is cut off with fewer rows than the limit: one explanation of an answer of a
 * large org that held fewer rows than the limit and lacked rows (decision record 0069). What Salesforce did there is
 * not known.
 *
 * It knows the few conditions the engine writes and refuses every other query, so that a test fails when the
 * engine asks for something else.
 */
import type { MockMetadata } from './mock-metadata.ts';

/** One row, as the Tooling API hands it out. */
export type MockDependencyRow = Readonly<Record<string, string | null>>;

/** A component of a row: its metadata type and its full name, such as `CustomField` and `Invoice__c.Amount__c`. */
export type MockEnd = readonly [type: string, fullName: string];

export interface MockDependencies {
  /** The rows the org holds. */
  readonly rows: MockDependencyRow[];
  /** A query gives at most this many rows. Salesforce stops at 2,000. */
  limit: number;
  /**
   * Rows the org holds and never hands out, which count against `limit` all the same: the org cuts an answer off
   * and then leaves them out of it. So an answer can be cut off with fewer rows than the limit, which is one
   * explanation of what an answer of a large org showed (decision record 0069). Whether Salesforce leaves rows
   * out in this way, and which, is not known. `null`: none.
   */
  hidden: ((row: MockDependencyRow) => boolean) | null;
  /** Whether the number of rows an answer says it has (`totalSize`) counts the hidden rows it was cut off with. */
  countsHidden: boolean;
  /** Every query that was asked, in order, as its SOQL. */
  readonly queries: string[];
  /** Set by a test to refuse a query: returns the code the org refuses it with, or `undefined` to answer it. */
  refuse: ((soql: string) => string | undefined) | null;
  /**
   * Set by a test to filter a row by another type of target than it writes: returns that type, or `undefined` for the
   * one it writes. Nebula-logger on a scratch org showed rows from Apex classes to `User` and other objects of the setup
   * that a condition naming that type did not give. That a condition leaving it out gives them is what decision record
   * 0185 expects, and was not seen. What Salesforce filters them by is not known.
   */
  filteredAs: ((row: MockDependencyRow) => string | undefined) | null;
  /**
   * The rows of `FlowDefinition`, or `null` for those the metadata of the mock org gives
   * (`MockMetadata.flowDefinitionRows`), and none without it.
   */
  flowDefinitions: Record<string, string | null>[] | null;
  /**
   * The rows of `Flow`, one per version of a flow, or `null` for those the metadata of the mock org gives
   * (`MockMetadata.flowRows`), and none without it.
   */
  flows: Record<string, string | null>[] | null;
  /** Answers one query of the Tooling API, with the metadata of the mock org if it has one. */
  answer(soql: string, metadata?: MockMetadata | null): { status: number; body: string };
}

/** The end of a row for a component, in the form Salesforce writes it. `id`: the id the org lists it with. */
function endOf([type, fullName]: MockEnd, id: string | null): { type: string; id: string; name: string } {
  const last = fullName.slice(fullName.lastIndexOf('.') + 1);
  if (type === 'CustomObject') {
    if (!fullName.includes('__')) return { type: 'StandardEntity', id: fullName, name: fullName };
    return { type, id: id ?? '', name: fullName.slice(0, fullName.lastIndexOf('__')) };
  }
  if (type === 'CustomMetadata') {
    return { type: `${fullName.slice(0, fullName.indexOf('.'))}__mdt`, id: id ?? '', name: last };
  }
  if (type === 'CustomField') return { type, id: id ?? '', name: last.replace(/__c$/, '') };
  return { type, id: id ?? '', name: last };
}

/**
 * A row from one component to another, as Salesforce would report it. With the metadata of the mock org, an end
 * has the id the org lists the component with. Without, or for a component the org does not list, it has an id
 * of its own that no listing holds.
 */
export function dependencyRow(metadata: MockMetadata | null, from: MockEnd, to: MockEnd): MockDependencyRow {
  const unlisted = (end: MockEnd): string => {
    let sum = 0;
    for (const char of `${end[0]}:${end[1]}`) sum = (sum * 31 + (char.codePointAt(0) ?? 0)) % 1_000_000_000;
    return `0Zzxx${String(sum).padStart(10, '0')}AAA`;
  };
  const a = endOf(from, metadata?.idOf(from[0], from[1]) ?? unlisted(from));
  const b = endOf(to, metadata?.idOf(to[0], to[1]) ?? unlisted(to));
  return {
    MetadataComponentId: a.id,
    MetadataComponentName: a.name,
    MetadataComponentNamespace: null,
    MetadataComponentType: a.type,
    RefMetadataComponentId: b.id,
    RefMetadataComponentName: b.name,
    RefMetadataComponentNamespace: null,
    RefMetadataComponentType: b.type,
  };
}

const refused = (errorCode: string, message: string): { status: number; body: string } => ({
  status: 400,
  body: JSON.stringify([{ message, errorCode }]),
});

/** The query of the versions of the flows, the one query of `FlowDefinition` the engine asks. */
const FLOW_VERSIONS = 'SELECT Id, DeveloperName, NamespacePrefix, ActiveVersionId, LatestVersionId FROM FlowDefinition';
/** The query of every version of the flows, the one query of `Flow` the engine asks. */
const EVERY_VERSION = 'SELECT Id, DefinitionId FROM Flow';

const answered = (entityTypeName: string, rows: readonly Readonly<Record<string, unknown>>[], total = rows.length) => {
  const records = rows.map((row) => ({ attributes: { type: entityTypeName }, ...row }));
  return {
    status: 200,
    body: JSON.stringify({
      size: records.length,
      totalSize: total,
      done: true,
      queryLocator: null,
      entityTypeName,
      records,
    }),
  };
};

const SELECT =
  /^SELECT MetadataComponentId, MetadataComponentName, MetadataComponentNamespace, MetadataComponentType, RefMetadataComponentId, RefMetadataComponentName, RefMetadataComponentNamespace, RefMetadataComponentType FROM (\w+)(?: WHERE (.+))?$/;
/** A condition on the type of the target that holds `StandardEntity`, alone or in a list. */
const STANDARD_AS_TARGET = /\bRefMetadataComponentType (?:= |NOT IN \((?:'[A-Za-z0-9_]+', )*)'StandardEntity'/;
const quotedList = (list: string): string[] => [...list.matchAll(/'([^']*)'/g)].map(([, value]) => value ?? '');

/**
 * The test one condition of a query stands for, or `null` for a condition the mock does not know. `filteredAs`: the type
 * of target a condition sees for a row, where it is not the one the row writes.
 */
function condition(
  clause: string,
  filteredAs: MockDependencies['filteredAs'],
): ((row: MockDependencyRow) => boolean) | null {
  const field = (row: MockDependencyRow, name: string): string =>
    (name === 'RefMetadataComponentType' ? filteredAs?.(row) : undefined) ?? row[name] ?? '';
  const equal = /^(MetadataComponentType|RefMetadataComponentType) = '([A-Za-z0-9_]+)'$/.exec(clause);
  if (equal !== null) return (row) => field(row, equal[1] ?? '') === equal[2];
  const notIn = /^(MetadataComponentType|RefMetadataComponentType) NOT IN \(((?:'[A-Za-z0-9_]+'(?:, )?)+)\)$/.exec(
    clause,
  );
  if (notIn !== null) {
    const values = new Set(quotedList(notIn[2] ?? ''));
    return (row) => !values.has(field(row, notIn[1] ?? ''));
  }
  const ids = /^MetadataComponentId (IN|NOT IN) \(((?:'[A-Za-z0-9]{15,18}'(?:, )?)+)\)$/.exec(clause);
  if (ids !== null) {
    const values = new Set(quotedList(ids[2] ?? '').map((id) => id.slice(0, 15)));
    return (row) => values.has((row['MetadataComponentId'] ?? '').slice(0, 15)) === (ids[1] === 'IN');
  }
  return null;
}

export function mockDependencies(rows: readonly MockDependencyRow[] = []): MockDependencies {
  const dependencies: MockDependencies = {
    rows: [...rows],
    limit: 2_000,
    hidden: null,
    countsHidden: false,
    queries: [],
    refuse: null,
    filteredAs: null,
    flowDefinitions: null,
    flows: null,
    answer: (soql, metadata = null) => {
      dependencies.queries.push(soql);
      const code = dependencies.refuse?.(soql);
      if (code !== undefined) return refused(code, `The mock org refuses the query (${code}).`);
      if (soql === FLOW_VERSIONS) {
        return answered('FlowDefinition', dependencies.flowDefinitions ?? metadata?.flowDefinitionRows() ?? []);
      }
      if (soql === EVERY_VERSION) return answered('Flow', dependencies.flows ?? metadata?.flowRows() ?? []);
      const parsed = SELECT.exec(soql);
      if (parsed === null) return refused('MALFORMED_QUERY', 'The mock org does not know this query.');
      if (parsed[1] !== 'MetadataComponentDependency') {
        return refused('INVALID_TYPE', `sObject type '${parsed[1] ?? ''}' is not supported.`);
      }
      // Salesforce does not answer a query that names a standard object as the type of the target, and the
      // test org did not answer the one that leaves that type out by name either.
      if (STANDARD_AS_TARGET.test(parsed[2] ?? '')) {
        return refused('INVALID_TYPE_FOR_OPERATION', 'The mock org does not filter on a standard object.');
      }
      const tests =
        (parsed[2] ?? '') === ''
          ? []
          : (parsed[2] ?? '').split(' AND ').map((clause) => condition(clause, dependencies.filteredAs));
      if (tests.includes(null)) return refused('MALFORMED_QUERY', 'The mock org does not know this condition.');
      const kept = dependencies.rows
        .filter((row) => tests.every((test) => test?.(row) === true))
        .slice(0, dependencies.limit);
      const records = kept.filter((row) => dependencies.hidden?.(row) !== true);
      return answered('MetadataComponentDependency', records, dependencies.countsHidden ? kept.length : records.length);
    },
  };
  return dependencies;
}
