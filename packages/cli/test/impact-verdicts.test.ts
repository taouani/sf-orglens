/**
 * `orglens impact --change`: each result judged on a delete of the component or a change of the data type of a field
 * (decision record 0122), in the text, the JSON and the exit codes, and the gate of `--fail-on` (decision record 0123).
 *
 * The verdicts themselves are tested in the engine, against answer key v4. Here the fixture project is asked through
 * the command line, and what is printed is held against golden files.
 */
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as Engine from '@sf-orglens/engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterAll(dirs.cleanUp);

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));
const AMOUNT = 'CustomField:invoice__c.amount__c';
const DUE_DATE = 'CustomField:invoice__c.due_date__c';

describe('orglens impact --change', () => {
  // One workspace with a copy of the fixture project as its only source and one snapshot of it serves every question:
  // none of them changes it.
  let dir = '';
  beforeAll(async () => {
    dir = dirs.next();
    cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n');
    const taken = await orglens(dir, ['snapshot', 'fixture']);
    expect(taken.stderr).toBe('');
  });

  it.each([
    ['the delete of a field', [AMOUNT, '--change', 'delete'], 'amount-delete'],
    ['the change of the type of a field from a date to a text', [DUE_DATE, '--change', 'type:Text'], 'due-date-text'],
  ])('prints the verdicts of %s as its golden file says', async (_what, args, file) => {
    const shown = await orglens(dir, ['impact', ...args]);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot(`./golden/impact-${file}.txt`);
    // The JSON gives each result its verdict and why, and counts them.
    const json = await orglensJson(dir, ['impact', ...args]);
    expect(json).toMatchObject({ code: 0, command: 'impact', ok: true, error: null });
    const data = json.data as Engine.ImpactReport;
    const counted = { refused: 0, breaks: 0, unknown: 0, reached: 0 };
    for (const result of data.results) {
      expect([result.key, typeof result.verdict, typeof result.why]).toEqual([result.key, 'string', 'string']);
      if (result.verdict !== null) counted[result.verdict] += 1;
      // The text lists each result with its verdict.
      const literal = result.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(shown.stdout).toMatch(new RegExp(`^${String(result.verdict)} +${String(result.depth)} +${literal} `, 'm'));
    }
    expect(data.verdicts).toEqual(counted);
    // The JSON keeps the order of the walk, by depth: only the text lists the results by their verdict.
    const depths = data.results.map((result) => result.depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });

  it('says which change it judges on, with the type the field has, and nothing without a change', async () => {
    const deleted = (await orglensJson(dir, ['impact', AMOUNT, '--change', 'delete'])).data as Engine.ImpactReport;
    expect(deleted.change).toEqual({ kind: 'delete' });
    // A type is named in any case, and given as the Metadata API writes it.
    const retyped = (await orglensJson(dir, ['impact', DUE_DATE, '--change', 'type:text'])).data as Engine.ImpactReport;
    expect(retyped.change).toEqual({ kind: 'type', to: 'Text', from: 'Date' });
    const plain = (await orglensJson(dir, ['impact', AMOUNT])).data as Engine.ImpactReport;
    expect([plain.change, plain.verdicts]).toEqual([null, null]);
    expect(plain.results.every((result) => result.verdict === null && result.why === null)).toBe(true);
    expect((await orglens(dir, ['impact', AMOUNT])).stdout).not.toMatch(/VERDICT|judged|Why:/);
  });

  it('counts the verdicts of every result, also of those a limit leaves out', async () => {
    const all = (await orglensJson(dir, ['impact', AMOUNT, '--change', 'delete'])).data as Engine.ImpactReport;
    const limited = (await orglensJson(dir, ['impact', AMOUNT, '--change', 'delete', '--limit', '3']))
      .data as Engine.ImpactReport;
    expect(limited.results.length).toBeLessThan(all.results.length);
    expect(limited.verdicts).toEqual(all.verdicts);
    expect(limited.results).toEqual(all.results.slice(0, limited.results.length));
  });

  it('judges a component that nothing refers to on its delete, and says nothing of verdicts', async () => {
    const shown = await orglens(dir, ['impact', 'Invoice__c.Unused_Field__c', '--change', 'delete']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout).toContain('Each component is judged on the delete.');
    expect(shown.stdout).not.toMatch(/Salesforce refuses|Why:/);
    const data = (await orglensJson(dir, ['impact', 'Invoice__c.Unused_Field__c', '--change', 'delete']))
      .data as Engine.ImpactReport;
    expect([data.results, data.verdicts]).toEqual([[], { refused: 0, breaks: 0, unknown: 0, reached: 0 }]);
  });

  it('ends with 3 where a result has the verdict of --fail-on or a stronger one, and says so', async () => {
    const plain = await orglens(dir, ['impact', AMOUNT, '--change', 'delete']);
    const data = (await orglensJson(dir, ['impact', AMOUNT, '--change', 'delete'])).data as Engine.ImpactReport;
    const { refused, breaks, unknown } = data.verdicts ?? { refused: 0, breaks: 0, unknown: 0 };
    expect([refused, breaks, unknown].every((counted) => counted > 0)).toBe(true);
    for (const [failOn, named, breached] of [
      ['refused', 'refused', refused],
      ['breaks', 'refused or breaks', refused + breaks],
      ['unknown', 'refused, breaks or unknown', refused + breaks + unknown],
    ] as const) {
      const shown = await orglens(dir, ['impact', AMOUNT, '--change', 'delete', '--fail-on', failOn]);
      expect(shown).toMatchObject({ code: 3, stderr: '' });
      // The text is the same, with one line more below the counts of the verdicts.
      const gate = `--fail-on ${failOn}: ${String(breached)} results have the verdict ${named}, so the command ends with 3.`;
      expect(shown.stdout.split('\n').filter((line) => line !== gate)).toEqual(plain.stdout.split('\n'));
      expect(shown.stdout).toMatch(/\nSalesforce refuses the delete because of \d+ of them\. [^\n]+\n--fail-on /);
      // The JSON is the same: the command did what it was asked, and only the exit code says that the gate is breached.
      const json = await orglensJson(dir, ['impact', AMOUNT, '--change', 'delete', '--fail-on', failOn]);
      expect(json).toMatchObject({ code: 3, ok: true, error: null });
      expect(json.data).toEqual(data);
    }
  });

  it('ends as without --fail-on where no result has such a verdict, and says that the gate holds', async () => {
    // The delete of a field set breaks what names it in a text, and nothing refuses it.
    const fieldSet = 'FieldSet:invoice__c.invoice_summary';
    const data = (await orglensJson(dir, ['impact', fieldSet, '--change', 'delete'])).data as Engine.ImpactReport;
    expect(data.verdicts).toEqual({ refused: 0, breaks: 2, unknown: 0, reached: 0 });
    const held = await orglens(dir, ['impact', fieldSet, '--change', 'delete', '--fail-on', 'refused']);
    expect(held).toMatchObject({ code: 0, stderr: '' });
    expect(held.stdout).toContain('\n--fail-on refused: no result has the verdict refused.\n');
    const breached = await orglens(dir, ['impact', fieldSet, '--change', 'delete', '--fail-on', 'breaks']);
    expect(breached).toMatchObject({ code: 3, stderr: '' });
    expect(breached.stdout).toContain(
      '\n--fail-on breaks: 2 results have the verdict refused or breaks, so the command ends with 3.\n',
    );
    // Nothing refers to the unused field, so no gate is breached.
    const unused = await orglens(dir, [
      'impact',
      'Invoice__c.Unused_Field__c',
      '--change',
      'delete',
      '--fail-on',
      'unknown',
    ]);
    expect(unused).toMatchObject({ code: 0, stderr: '' });
    expect(unused.stdout).toContain('\n--fail-on unknown: no result has the verdict refused, breaks or unknown.\n');
  });

  it('refuses a change of type of what is no field, to a type that is none or to the type the field has', async () => {
    for (const [args, message] of [
      [
        ['Invoice__c', '--change', 'type:Text'],
        'A change of type is of a field, and CustomObject:invoice__c is of the type CustomObject.',
      ],
      [[DUE_DATE, '--change', 'type:Banana'], '"Banana" is no data type of a field.'],
      [[DUE_DATE, '--change', 'type:DATE'], `The field ${DUE_DATE} is of the type Date already.`],
    ] as const) {
      const refused = await orglensJson(dir, ['impact', ...args]);
      expect(refused).toMatchObject({ code: 2, ok: false, data: null, error: { code: 'CHANGE_INVALID', message } });
    }
    const text = await orglens(dir, ['impact', DUE_DATE, '--change', 'type:Banana']);
    expect(text).toMatchObject({ code: 2, stdout: '' });
    expect(text.stderr).toMatch(/^error: "Banana" is no data type of a field\.\nhint: Name one of: AutoNumber, /);
  });

  it('rejects a change it cannot read, with --outgoing, and without a component, before anything is read', async () => {
    const empty = dirs.next();
    for (const [args, message] of [
      [[AMOUNT, '--change', 'remove'], '--change takes delete or type:<type>, and "remove" is neither.'],
      [[AMOUNT, '--change', 'type:'], '--change takes delete or type:<type>, and "type:" is neither.'],
      [
        [AMOUNT, '--change', 'type:Long Text'],
        '--change takes delete or type:<type>, and "type:Long Text" is neither.',
      ],
      [
        [AMOUNT, '--change', 'delete', '--outgoing'],
        'A change is judged on what refers to the component, and --outgoing asks what it refers to.',
      ],
      [
        [AMOUNT, '--fail-on', 'refused'],
        '--fail-on needs verdicts: it goes with --change, or with --base and --head, where a removed component is judged on its delete and a field whose type changes on that change.',
      ],
      [
        ['--change', 'delete', '--base', 'main', '--head', 'HEAD'],
        '--change is for a component asked about alone, and does not go with --base and --head.',
      ],
    ] as const) {
      // A folder without a workspace: the command line is refused before the workspace is looked for.
      const usage = await orglensJson(empty, ['impact', ...args]);
      expect(usage).toMatchObject({ code: 2, command: 'impact', ok: false, error: { code: 'USAGE', message } });
    }
    // `reached` is no gate: a component that still works breaches nothing.
    const reached = await orglens(empty, ['impact', AMOUNT, '--change', 'delete', '--fail-on', 'reached']);
    expect(reached).toMatchObject({ code: 2, stdout: '' });
    expect(reached.stderr).toMatch(/^error: option '--fail-on <verdict>' argument 'reached' is invalid/);
  });
});
