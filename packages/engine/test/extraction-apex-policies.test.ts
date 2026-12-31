/**
 * The event that a transaction security policy gives the class that is its condition (decision record 0256): the method
 * `evaluate(SObject event)` of the class is given a record of the event the file of the policy names.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { ApexSource, codes, told } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** A class that reads the event it is given by the names of fields, and by a call of a method of its own. */
const CONDITION = [
  'global class DownloadLimit implements TxnSecurity.EventCondition {',
  "    public Boolean evaluate(SObject event) { return event.get('RowsProcessed') != null && isLarge(event); }",
  '    private Boolean isLarge(ReportEvent event) { return event.RowsProcessed > 100; }',
  "    private Boolean isLarge(SObject event) { return event.get('Name') != null; }",
  "    public class Inner { public Boolean evaluate(SObject event) { return event.get('Name') != null; } }",
  '}',
  '',
].join('\n');

const analysed = (...policies: readonly (readonly [cls: string, event: string])[]): SourceAnalysis => {
  const source = new ApexSource();
  source.apexClass('DownloadLimit', CONDITION);
  policies.forEach(([cls, event], index) => {
    const name = `Policy_${String(index + 1)}`;
    const file = source.file(
      `transactionSecurityPolicies/${name}.transactionSecurityPolicy-meta.xml`,
      `<?xml version="1.0" encoding="UTF-8"?>\n<TransactionSecurityPolicy xmlns="http://soap.sforce.com/2006/04/metadata">${cls === '' ? '' : `<apexClass>${cls}</apexClass>`}<eventName>${event}</eventName><type>CustomApexPolicy</type></TransactionSecurityPolicy>\n`,
    );
    source.listed.push({ type: 'TransactionSecurityPolicy', fullName: name, files: [file] });
  });
  // The org lists the event, so a method can declare a parameter of it.
  return analyseSource(source.tree, source.listed, { apex: reader, objects: ['ReportEvent'] });
};
const of = (analysis: SourceAnalysis): string[] => told(analysis).filter((one) => one.startsWith('2:'));

describe('the condition of a transaction security policy', () => {
  it('is given a record of the event of the policy', () => {
    const analysis = analysed(['downloadlimit', 'ReportEvent']);
    expect(of(analysis)).toEqual([
      '2:64 reads CustomField:reportevent.rowsprocessed [RowsProcessed] external text',
      // The code declares it as an `SObject`, and that is what chooses the method.
      '2:91 calls ApexClass:downloadlimit#method:islarge(sobject) [isLarge] resolved call',
    ]);
    // The other methods with a record of no known object, among them one of the same name of an inner class.
    expect(codes(analysis.issues)).toEqual(['warning PATH_NOT_FOLLOWED', 'warning PATH_NOT_FOLLOWED']);
  });

  it('is given a record of no known object where no policy names it, or where two name it with two events', () => {
    const three = ['warning PATH_NOT_FOLLOWED', 'warning PATH_NOT_FOLLOWED', 'warning PATH_NOT_FOLLOWED'];
    expect(codes(analysed().issues)).toEqual(three);
    expect(codes(analysed(['', 'ReportEvent'], ['Elsewhere', 'ReportEvent']).issues)).toEqual(three);
    expect(codes(analysed(['DownloadLimit', 'ReportEvent'], ['DownloadLimit', 'ApiEvent']).issues)).toEqual(three);
    expect(codes(analysed(['DownloadLimit', 'ReportEvent'], ['DownloadLimit', 'reportevent']).issues)).toHaveLength(2);
  });

  it('leaves a policy that cannot be read alone, as a file of a type that is not analysed', () => {
    const analysis = analysed(['Download<Limit', 'ReportEvent'], ['DownloadLimit', 'a b']);
    expect(codes(analysis.issues).filter((one) => !one.endsWith('PATH_NOT_FOLLOWED'))).toEqual([]);
  });
});
