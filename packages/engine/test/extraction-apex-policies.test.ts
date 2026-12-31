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

/** Adds the policy whose condition is the class `cls`, or that has no class where the name is empty. */
const policy = (source: ApexSource, cls: string, event: string): void => {
  const name = `Policy_${String(source.listed.length)}`;
  const file = source.file(
    `transactionSecurityPolicies/${name}.transactionSecurityPolicy-meta.xml`,
    `<?xml version="1.0" encoding="UTF-8"?>\n<TransactionSecurityPolicy xmlns="http://soap.sforce.com/2006/04/metadata">${cls === '' ? '' : `<apexClass>${cls}</apexClass>`}<eventName>${event}</eventName><type>CustomApexPolicy</type></TransactionSecurityPolicy>\n`,
  );
  source.listed.push({ type: 'TransactionSecurityPolicy', fullName: name, files: [file] });
};
const analysed = (...policies: readonly (readonly [cls: string, event: string])[]): SourceAnalysis => {
  const source = new ApexSource();
  source.apexClass('DownloadLimit', CONDITION);
  for (const [cls, event] of policies) policy(source, cls, event);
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
      // The method is given the event, and reads a field of it (decision record 0257).
      '2:91 reads CustomField:reportevent.name [Name] external text',
    ]);
    // The method of the same name of an inner class, with a record of no known object.
    expect(codes(analysis.issues)).toEqual(['warning PATH_NOT_FOLLOWED']);
  });

  it('is given a record of no known object where no policy names it, or where two name it with two events', () => {
    const three = ['warning PATH_NOT_FOLLOWED', 'warning PATH_NOT_FOLLOWED', 'warning PATH_NOT_FOLLOWED'];
    expect(codes(analysed().issues)).toEqual(three);
    expect(codes(analysed(['', 'ReportEvent'], ['Elsewhere', 'ReportEvent']).issues)).toEqual(three);
    expect(codes(analysed(['DownloadLimit', 'ReportEvent'], ['DownloadLimit', 'ApiEvent']).issues)).toEqual(three);
    expect(codes(analysed(['DownloadLimit', 'ReportEvent'], ['DownloadLimit', 'reportevent']).issues)).toHaveLength(1);
  });

  it('is given a record of no known object where a policy of it, or any policy, is not known whole', () => {
    // The name of no event, and a file that ends in the middle: it could name any class.
    for (const other of [
      ['DownloadLimit', 'a b'],
      ['DownloadLimit', 'Invoice__c'],
      ['Elsewhere<', 'ReportEvent'],
    ] as const) {
      const analysis = analysed(['DownloadLimit', 'ReportEvent'], other);
      expect(codes(analysis.issues), other.join(' ')).toEqual(Array(3).fill('warning PATH_NOT_FOLLOWED'));
    }
  });

  /** What a class `Watch` with this method reads, and its issues, where a policy gives it the event `ReportEvent`. */
  const read = (method: string, ...more: readonly (readonly [cls: string, event: string])[]): string[] => {
    const source = new ApexSource();
    source.apexClass('Watch', `global virtual class Watch {\n    ${method}\n}\n`);
    source.apexClass('Watch_All', 'global class Watch_All extends Watch {}\n');
    for (const [cls, event] of [['Watch', 'ReportEvent'] as const, ...more]) policy(source, cls, event);
    const analysis = analyseSource(source.tree, source.listed, {
      apex: reader,
      objects: ['ReportEvent', 'LoginEvent'],
    });
    return [...told(analysis).filter((one) => !one.includes(' extends ')), ...codes(analysis.issues)];
  };

  it('says itself what it is given where it asks for the kind of the record', () => {
    const plain = read("global Boolean evaluate(SObject event) { return event.get('RowsProcessed') != null; }");
    expect(plain).toEqual(['2:64 reads CustomField:reportevent.rowsprocessed [RowsProcessed] external text']);
    expect(
      read(
        "global Boolean evaluate(SObject event) { if (event instanceof LoginEvent) { return event.get('Browser') != null; } return false; }",
      ),
    ).toEqual([
      // The way it runs only for a record of the kind it asks for (decision record 0257).
      '2:67 uses-type CustomObject:loginevent [LoginEvent] external type',
      '2:99 reads CustomField:loginevent.browser [Browser] external text',
    ]);
    expect(
      read(
        "global Boolean evaluate(SObject event) { switch on event { when ReportEvent r { return r.RowsProcessed > 1; } when else { return event.get('Browser') != null; } } }",
      ),
    ).toContain('warning PATH_NOT_FOLLOWED');
    // Another record that the code puts into the parameter, and a method with one parameter more.
    expect(
      read(
        "global Boolean evaluate(SObject event) { event = other(); return event.get('Browser') != null; } SObject other() { return null; }",
      ),
    ).toContain('warning PATH_NOT_FOLLOWED');
    expect(
      read("global Boolean evaluate(SObject event, Integer most) { return event.get('Browser') != null; }"),
    ).toEqual(['warning PATH_NOT_FOLLOWED']);
  });

  it('is also the method that a condition has from a class it extends', () => {
    const method = "global Boolean evaluate(SObject event) { return event.get('RowsProcessed') != null; }";
    expect(read(method, ['Watch_All', 'ReportEvent'])).toEqual([
      '2:64 reads CustomField:reportevent.rowsprocessed [RowsProcessed] external text',
    ]);
    // It runs with the event of each condition (decision record 0259).
    expect(read(method, ['Watch_All', 'LoginEvent'])).toEqual([
      '2:64 reads CustomField:loginevent.rowsprocessed [RowsProcessed] external text',
      '2:64 reads CustomField:reportevent.rowsprocessed [RowsProcessed] external text',
    ]);
  });
});
