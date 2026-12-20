/**
 * `orglens impact --base <commit> --head <commit>`: the text a person reads, the JSON a script reads, the snapshot each
 * change is asked about in, and what the command line refuses (decision record 0120).
 *
 * The changes themselves are held against answer key v4 in the engine (`changes-history.test.ts`). Here two commits of
 * the fixture project are asked about through the command line: the second changes the discount of
 * `InvoicePricing.discount(Account)` and deletes two fields of `Invoice__c`. The text and the JSON are held against
 * golden files, with the ids of the commits, the times and the version of the engine written as names, and so is the
 * Markdown of `--markdown` (decision record 0121). The two fields are judged on their delete, and `--fail-on` ends the
 * command with 3 on their verdicts (decision record 0123). What the command line cannot make happen, such as an answer
 * too large for a comment, is shown by a report of the engine that is changed on its way to the Markdown.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as Engine from '@sf-orglens/engine';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cliVersion } from '../src/version.ts';
import { commitAll } from './helpers/git.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

/** How a test changes the report of the engine before the command line reads it. `null`: it does not. */
const reports = vi.hoisted(() => ({
  change: null as ((report: Engine.ChangesReport) => Engine.ChangesReport) | null,
}));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  return {
    ...engine,
    openWorkspace: async (locator?: Engine.WorkspaceLocator): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator);
      const change = reports.change;
      if (change === null) return workspace;
      return {
        ...workspace,
        impactOfChanges: async (source, query) => change(await workspace.impactOfChanges(source, query)),
      };
    },
  };
});
afterEach(() => {
  reports.change = null;
});

const dirs = tempDirs();
afterAll(() => {
  dirs.cleanUp();
});

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));
const DEFAULT = 'project/force-app/main/default';

/** The ids of the two commits, and the workspace. */
let dir: string;
let base: string;
let head: string;

beforeAll(() => {
  dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  base = commitAll(join(dir, 'project'), dirs.next());
  const pricing = join(dir, DEFAULT, 'classes/InvoicePricing.cls');
  const before = readFileSync(pricing, 'utf8');
  const after = before.replace("account.Tier__c == 'Gold' ? 0.1 : 0;", "account.Tier__c == 'Gold' ? 0.15 : 0;");
  expect(after).not.toBe(before);
  writeFileSync(pricing, after);
  for (const field of ['Paid_Date__c', 'Unused_Field__c']) {
    rmSync(join(dir, DEFAULT, `objects/Invoice__c/fields/${field}.field-meta.xml`));
  }
  head = commitAll(join(dir, 'project'), dirs.next());
  writeFileSync(
    join(dir, 'orglens.toml'),
    `schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n` +
      `[sources.deployed]\nkind = "git"\nrepo = "project"\nref = "${base}"\n`,
  );
});

/** The command line that asks about the changes between the two commits. */
const asking = (): string[] => ['impact', '--source', 'project', '--base', base, '--head', head];

/** A text with the ids of the two commits written as names, whole or as the text shows their first characters. */
function named(text: string): string {
  return text
    .replaceAll(base, '<base>')
    .replaceAll(head, '<head>')
    .replaceAll(base.slice(0, 10), '<base>')
    .replaceAll(head.slice(0, 10), '<head>');
}

/** The lines of the Markdown that say what it leaves out, as the command writes them. */
const cutAnswers = (left: number): string =>
  `${String(left)} answers are left out, so that the comment stays within the size GitHub takes. The command line shows them.`;
const cutRows = (left: number): string =>
  `${String(left)} more changes are not in the table, and no answer is shown, so that the comment stays within the size GitHub takes. The command line shows them all.`;
/**
 * The room the Markdown keeps free for those two lines, each after an empty line, with the numbers they would have if
 * all were left out: of `changes` changes, `answers` of which have an answer to show.
 */
const kept = (changes: number, answers: number): number => cutRows(changes).length + cutAnswers(answers).length + 4;

/** The JSON of a report, with what changes from run to run written as names. */
function stable(data: unknown): string {
  const text = JSON.stringify(
    data,
    (key, value: unknown) => {
      if (key === 'finishedAt' && typeof value === 'string') return '<time>';
      if (key === 'analysedBy' && typeof value === 'string') return '<version>';
      return value;
    },
    2,
  );
  return `${named(text)}\n`;
}

describe('orglens impact --base --head', () => {
  it('names each change, the snapshot it is asked about in, and what refers to it', async () => {
    const shown = await orglens(dir, ['impact', '--source', 'project', '--base', base, '--head', head]);
    expect(shown.stderr).toBe('');
    // The answers are not complete, as for any project that has types not analysed yet, and none may miss something.
    expect(shown.code).toBe(0);
    await expect(named(shown.stdout)).toMatchFileSnapshot('./golden/impact-changes.txt');
  });

  it('gives the answers in JSON, as the schema says', async () => {
    const shown = await orglensJson(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--depth',
      '1',
    ]);
    expect(shown.ok).toBe(true);
    expect(shown.code).toBe(0);
    await expect(stable(shown.data)).toMatchFileSnapshot('./golden/impact-changes.json');
  });

  it('asks about a change in the latest snapshot of another source where that holds it', async () => {
    await orglens(dir, ['snapshot', 'deployed']);
    const shown = await orglensJson(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--in',
      'deployed',
      '--depth',
      '1',
    ]);
    const data = shown.data as {
      in: { source: string } | null;
      changes: { key: string; askedIn: string | null; answer: { snapshot: { source: string } } | null }[];
    };
    expect(data.in?.source).toBe('deployed');
    expect(data.changes.map((change) => [change.key, change.askedIn, change.answer?.snapshot.source ?? null])).toEqual([
      ['ApexClass:invoicepricing', null, null],
      ['ApexClass:invoicepricing#method:discount(account)', 'in', 'deployed'],
      ['CustomField:invoice__c.paid_date__c', 'in', 'deployed'],
      ['CustomField:invoice__c.unused_field__c', 'in', 'deployed'],
    ]);
    const text = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--in',
      'deployed',
      '--markdown',
      'in.md',
    ]);
    expect(text.stdout).toContain(
      'A change that snapshot #5 of "deployed" holds is asked about there, and any other in the snapshot of a commit.',
    );
    expect(text.stdout).toContain(
      'What refers to CustomField:invoice__c.paid_date__c, in snapshot #5 of "deployed", judged on the delete:',
    );
    // The Markdown names the source, as a reader has snapshots of their own.
    const markdown = readFileSync(join(dir, 'in.md'), 'utf8').split('\n');
    expect(markdown).toContain('A change that the latest snapshot of `deployed` holds is asked about there.');
    expect(markdown).toContain(
      '| removed | `CustomField:invoice__c.paid_date__c` | `deployed` | 29 | no | 12 refused, 4 breaks, 13 reached |',
    );
    expect(markdown).toContain(
      '9 more are not listed here. `orglens impact "CustomField:invoice__c.paid_date__c" --source deployed --change delete` lists them in a snapshot of `deployed`.',
    );
  });

  it('counts the results the answers list, and says when --limit leaves some out', async () => {
    const shown = await orglens(dir, ['impact', '--source', 'project', '--base', base, '--head', head, '--limit', '1']);
    expect(shown.stdout).toContain(
      '3 changes are asked about, and 4 components refer to them, not counting those --limit leaves out.',
    );
    // The verdicts count every result, as --fail-on does, and say so.
    expect(shown.stdout).toContain(
      'Salesforce refuses a change because of 12 of their results. 4 break and 13 still work. These verdicts count the results --limit leaves out too.',
    );
    const data = (
      await orglensJson(dir, ['impact', '--source', 'project', '--base', base, '--head', head, '--limit', '1'])
    ).data as {
      counts: { results: number };
      changes: { answer: { results: unknown[]; beyondLimit: number } | null }[];
    };
    // Each answer lists the first result and the class beside the member it is found by.
    expect(data.counts.results).toBe(4);
    expect(data.changes.map((change) => change.answer?.beyondLimit ?? null)).toEqual([null, 3, 27, 0]);
  });

  it('judges the removed fields on their delete, and ends with 3 where a result has the verdict of --fail-on', async () => {
    const plain = await orglens(dir, asking());
    const data = (await orglensJson(dir, asking())).data as Engine.ChangesReport;
    // The changed method is no delete and no change of type, and is not judged (decision record 0123).
    expect(data.changes.map((change) => [change.key, change.answer?.change ?? null])).toEqual([
      ['ApexClass:invoicepricing', null],
      ['ApexClass:invoicepricing#method:discount(account)', null],
      ['CustomField:invoice__c.paid_date__c', { kind: 'delete' }],
      ['CustomField:invoice__c.unused_field__c', { kind: 'delete' }],
    ]);
    expect(data.counts.verdicts).toEqual({ refused: 12, breaks: 4, unknown: 0, reached: 13 });
    // Each run takes two snapshots of its own, so the texts are held against each other without their numbers.
    const unnumbered = (text: string): string[] => text.replace(/#\d+|--snapshot \d+/g, '#').split('\n');
    for (const [failOn, named, breached] of [
      ['refused', 'refused', 12],
      ['breaks', 'refused or breaks', 16],
      ['unknown', 'refused, breaks or unknown', 16],
    ] as const) {
      const shown = await orglens(dir, [...asking(), '--fail-on', failOn, '--markdown', 'gate.md']);
      expect(shown).toMatchObject({ code: 3, stderr: '' });
      const gate = `--fail-on ${failOn}: ${String(breached)} results have the verdict ${named}, so the command ends with 3.`;
      // The text is the same, with the line of the gate below the counts of the verdicts.
      expect(unnumbered(shown.stdout).filter((line) => line !== gate)).toEqual(unnumbered(plain.stdout));
      expect(shown.stdout).toContain(` 4 break and 13 still work.\n${gate}\n`);
      expect(readFileSync(join(dir, 'gate.md'), 'utf8').split('\n')).toContain(`**${gate}**`);
      // The JSON is the same: only the exit code says that the gate is breached.
      const json = await orglensJson(dir, [...asking(), '--fail-on', failOn]);
      expect(json).toMatchObject({ code: 3, ok: true, error: null });
      expect((json.data as Engine.ChangesReport).counts).toEqual(data.counts);
    }
    // Where the second commit changes nothing, nothing breaches the gate.
    const same = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      head,
      '--head',
      head,
      '--fail-on',
      'unknown',
      '--markdown',
      'same-gate.md',
    ]);
    expect(same).toMatchObject({ code: 0, stderr: '' });
    const holds = '--fail-on unknown: no result has the verdict refused, breaks or unknown.';
    expect(same.stdout.split('\n').slice(-2)).toEqual([holds, '']);
    // The Markdown gives it in bold, as where the second commit changes something.
    expect(readFileSync(join(dir, 'same-gate.md'), 'utf8').split('\n').slice(-2)).toEqual([`**${holds}**`, '']);
  });

  it('ends with 3 before 5 where a result breaches --fail-on, and judges a field whose type changed', async () => {
    const broken = dirs.next();
    cpSync(FIXTURE, join(broken, 'project'), { recursive: true });
    const first = commitAll(join(broken, 'project'), dirs.next());
    const classes = join(broken, DEFAULT, 'classes');
    writeFileSync(join(classes, 'Broken.cls'), 'public class Broken {\n    void run( {\n}\n');
    cpSync(join(classes, 'InvoicePricing.cls-meta.xml'), join(classes, 'Broken.cls-meta.xml'));
    rmSync(join(broken, DEFAULT, 'objects/Invoice__c/fields/Paid_Date__c.field-meta.xml'));
    const due = join(broken, DEFAULT, 'objects/Invoice__c/fields/Due_Date__c.field-meta.xml');
    const before = readFileSync(due, 'utf8');
    const after = before
      .replace('<defaultValue>TODAY() + 30</defaultValue>', '<defaultValue>TEXT(TODAY() + 30)</defaultValue>')
      .replace('<type>Date</type>', '<length>10</length>\n    <type>Text</type>');
    expect(after).not.toBe(before);
    writeFileSync(due, after);
    const second = commitAll(join(broken, 'project'), dirs.next());
    writeFileSync(
      join(broken, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n',
    );
    const args = ['impact', '--base', first, '--head', second, '--depth', '1', '--markdown', 'gate.md'];
    // Without the gate the answer may miss something, so the command ends with 5.
    expect((await orglensJson(broken, args)).code).toBe(5);
    // A result that breaches the gate ends it with 3 all the same, and the JSON stays as it is.
    const shown = await orglensJson(broken, [...args, '--fail-on', 'refused']);
    expect([shown.ok, shown.code]).toEqual([true, 3]);
    expect(shown.data).toMatchObject({ comparisonComplete: false, mayMiss: true });
    const data = shown.data as Engine.ChangesReport;
    const due__c = data.changes.find((change) => change.key === 'CustomField:invoice__c.due_date__c');
    expect(due__c?.answer?.change).toEqual({ kind: 'type', to: 'Text', from: 'Date' });
    expect(due__c?.answer?.verdicts?.refused).toBeGreaterThan(0);

    const text = await orglens(broken, [...args, '--fail-on', 'refused']);
    expect(text.code).toBe(3);
    expect(text.stdout).toMatch(
      /What refers to CustomField:invoice__c.due_date__c, in snapshot #\d+ \(head\), judged on the change of its type from Date to Text:\n/,
    );
    expect(text.stdout).toMatch(
      /\n--fail-on refused: \d+ results have the verdict refused, so the command ends with 3\.\n/,
    );
    const markdown = readFileSync(join(broken, 'gate.md'), 'utf8');
    expect(markdown).toContain('Each component is judged on the change of its type from Date to Text.');
    expect(markdown).toMatch(
      /\n\*\*--fail-on refused: \d+ results have the verdict refused, so the command ends with 3\.\*\*\n/,
    );
    // The command that lists an answer in full cannot judge a field that has its new type there.
    const more = markdown.split('\n').filter((line) => line.includes('"CustomField:invoice__c.due_date__c"'));
    expect(more.length).toBe(1);
    expect(more[0]).toMatch(/ --source project --depth 1` lists them, without verdicts, in a snapshot of commit /);
  });

  it('ends with 5 where an analysis had an error, as the comparison may then miss a change', async () => {
    const broken = dirs.next();
    cpSync(FIXTURE, join(broken, 'project'), { recursive: true });
    const first = commitAll(join(broken, 'project'), dirs.next());
    const classes = join(broken, DEFAULT, 'classes');
    writeFileSync(join(classes, 'Broken.cls'), 'public class Broken {\n    void run( {\n}\n');
    cpSync(join(classes, 'InvoicePricing.cls-meta.xml'), join(classes, 'Broken.cls-meta.xml'));
    const second = commitAll(join(broken, 'project'), dirs.next());
    writeFileSync(
      join(broken, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n',
    );
    const shown = await orglensJson(broken, ['impact', '--base', first, '--head', second, '--depth', '1']);
    expect(shown.code).toBe(5);
    expect(shown.data).toMatchObject({ comparisonComplete: false, complete: false, mayMiss: true });
    const text = await orglens(broken, ['impact', '--base', first, '--head', second, '--depth', '1']);
    expect(text.code).toBe(5);
    expect(text.stdout).toContain('the comparison may miss a change');
    // The one change, the class, is asked about, and its answer is not complete either.
    expect(text.stdout).toContain(
      ', and what refers to the one change asked about is not all known, as its answer says below.',
    );
  });

  it('says which commit failed where the snapshot of one of them fails', async () => {
    const failing = dirs.next();
    cpSync(FIXTURE, join(failing, 'project'), { recursive: true });
    const first = commitAll(join(failing, 'project'), dirs.next());
    rmSync(join(failing, 'project', 'sfdx-project.json'));
    const second = commitAll(join(failing, 'project'), dirs.next());
    writeFileSync(
      join(failing, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n',
    );
    const shown = await orglensJson(failing, ['impact', '--base', first, '--head', second]);
    expect(shown.error).toMatchObject({
      code: 'SOURCE_READ_FAILED',
      details: { reason: 'PROJECT_FILE_MISSING', commit: second },
    });
    expect(shown.error?.message).toContain(
      `The snapshot of the second commit, ${second.slice(0, 10)}, failed, and snapshot #1 of the first commit is the latest of "project" now.`,
    );
    // The other way round, the snapshot of the first commit fails, and no snapshot of the second is taken.
    const reversed = await orglensJson(failing, ['impact', '--base', second, '--head', first]);
    expect(reversed.error).toMatchObject({
      code: 'SOURCE_READ_FAILED',
      details: { reason: 'PROJECT_FILE_MISSING', commit: second },
    });
    expect(reversed.error?.message).toMatch(
      new RegExp(`^The snapshot of the first commit, ${second.slice(0, 10)}, failed\\. `),
    );
  });

  it('says so where the second commit changes nothing', async () => {
    const shown = await orglens(dir, ['impact', '--source', 'project', '--base', head, '--head', head]);
    // The two commits are one, and so are their snapshots (decision record 0215).
    expect(named(shown.stdout).split('\n')[0]).toMatch(
      /^What refers to the changes of "project" from commit <head> to commit <head>, in snapshot #\d+\.$/,
    );
    expect(named(shown.stdout).split('\n').slice(1)).toEqual([
      'The second commit adds, removes and changes no component.',
      '',
    ]);
    expect(shown.code).toBe(0);
  });

  it.each([
    [['impact', 'Invoice__c.Amount__c', '--base', 'main'], 'A component is asked about alone'],
    [['impact', 'Invoice__c.Amount__c', '--markdown', 'impact.md'], 'A component is asked about alone'],
    [['impact', '--markdown', 'impact.md'], '--base and --head are given together'],
    [['impact'], 'Name the component to ask about, or the two commits'],
    [['impact', '--base', 'main'], '--base and --head are given together'],
    [['impact', '--head', 'main', '--source', 'project'], '--base and --head are given together'],
    [
      ['impact', '--base', 'main', '--head', 'main', '--snapshot', '1'],
      '--snapshot does not go with --base and --head',
    ],
    [['impact', '--base', 'main', '--head', 'main', '--outgoing'], '--outgoing does not go with --base and --head'],
    [['impact', '--base', 'main', '--head', 'main'], 'The workspace declares 2 sources of the kind "git"'],
  ])('refuses %j', async (args, message) => {
    const shown = await orglensJson(dir, args);
    expect(shown.code).toBe(2);
    expect(shown.error).toMatchObject({ code: 'USAGE' });
    expect(shown.error?.message).toContain(message);
  });

  it('refuses a source of another kind, and --in that names the source itself', async () => {
    const other = dirs.next();
    cpSync(FIXTURE, join(other, 'project'), { recursive: true });
    commitAll(join(other, 'project'), dirs.next());
    writeFileSync(
      join(other, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n[sources.prod]\nkind = "org"\n',
    );
    const org = await orglensJson(other, ['impact', '--source', 'prod', '--base', 'main', '--head', 'main']);
    expect([org.code, org.error?.code]).toEqual([2, 'SOURCE_INVALID']);
    const itself = await orglensJson(other, ['impact', '--base', 'main', '--head', 'main', '--in', 'project']);
    expect([itself.code, itself.error?.code]).toEqual([2, 'SOURCE_INVALID']);
    const missing = await orglensJson(other, ['impact', '--base', 'main', '--head', 'main', '--in', 'prod']);
    expect([missing.code, missing.error?.code]).toEqual([2, 'SNAPSHOT_NOT_FOUND']);
    // A workspace without a repository among its sources.
    writeFileSync(join(other, 'orglens.toml'), 'schema_version = 1\n[sources.prod]\nkind = "org"\n');
    const none = await orglensJson(other, ['impact', '--base', 'main', '--head', 'main']);
    expect([none.code, none.error?.code]).toEqual([2, 'USAGE']);
    expect(none.error?.message).toContain('The workspace declares no source of the kind "git"');
  });

  it('writes the answer as Markdown for a comment on a pull request', async () => {
    const shown = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--markdown',
      'impact.md',
    ]);
    expect([shown.code, shown.stderr]).toEqual([0, '']);
    // The text is written as without --markdown.
    expect(shown.stdout).toContain('3 changes are asked about');
    const markdown = named(readFileSync(join(dir, 'impact.md'), 'utf8')).replaceAll(cliVersion(), '<version>');
    await expect(markdown).toMatchFileSnapshot('./golden/impact-changes.md');
  });

  it('leaves answers out from the last back, where the Markdown would be too large for a comment', async () => {
    // Each answer about the removed field, 120 times, under a key of its own: each lists 20 results in the Markdown.
    reports.change = (report) => {
      const field = report.changes.find((change) => change.key === 'CustomField:invoice__c.paid_date__c');
      if (field === undefined) throw new Error('The report has no answer about the field.');
      const copies = Array.from({ length: 120 }, (_, at) => ({
        ...field,
        key: `CustomField:invoice__c.copy_${String(at).padStart(3, '0')}__c` as typeof field.key,
      }));
      return { ...report, changes: [...report.changes, ...copies] };
    };
    const shown = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--markdown',
      'large.md',
    ]);
    expect(shown.code).toBe(0);
    const markdown = readFileSync(join(dir, 'large.md'), 'utf8');
    expect(markdown.length).toBeLessThanOrEqual(60_000);
    const left = /\n(\d+) answers are left out, so that the comment stays within the size GitHub takes\./.exec(
      markdown,
    );
    expect(left).not.toBeNull();
    const shownAnswers = markdown.split('\n<details>').length - 1;
    const answersLeft = Number(left?.[1]);
    // The table names every change, and the answers that are left out are the last ones: of the 124 changes, all but
    // the class have an answer to show.
    const rows = markdown.split('\n').filter((line) => /^\| (added|removed|changed) \|/.test(line));
    expect(rows).toHaveLength(124);
    expect(markdown).toContain('`CustomField:invoice__c.copy_119__c`');
    expect(shownAnswers + answersLeft).toBe(123);
    expect(shownAnswers).toBeGreaterThan(3);
    expect(markdown).toContain(`\n\n${cutAnswers(answersLeft)}\n`);
    expect(markdown).not.toContain('<summary><code>CustomField:invoice__c.copy_119__c</code>');
    // It keeps as many as fit beside the room kept for the lines that say what is left out: one answer more, as long
    // as the last shown, would not.
    const last = markdown.lastIndexOf('\n<details>');
    const section = markdown.indexOf('</details>', last) + '</details>'.length - last;
    const answers = markdown.length - (cutAnswers(answersLeft).length + 2);
    expect(answers).toBeLessThanOrEqual(60_000 - kept(124, 123));
    expect(answers + section + 1).toBeGreaterThan(60_000 - kept(124, 123));
  });

  it('leaves rows of the table out from the last back, and every answer, where the table alone is too large', async () => {
    // The removed field without results, 1,000 times: the rows alone are longer than a comment can be.
    reports.change = (report) => {
      const field = report.changes.find((change) => change.key === 'CustomField:invoice__c.unused_field__c');
      if (field === undefined) throw new Error('The report has no answer about the field.');
      const copies = Array.from({ length: 1000 }, (_, at) => ({
        ...field,
        key: `CustomField:invoice__c.copy_${String(at).padStart(4, '0')}__c` as typeof field.key,
      }));
      return { ...report, changes: [...report.changes, ...copies] };
    };
    const shown = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--markdown',
      'rows.md',
    ]);
    expect(shown.code).toBe(0);
    const markdown = readFileSync(join(dir, 'rows.md'), 'utf8');
    expect(markdown.length).toBeLessThanOrEqual(60_000);
    const left = /\n(\d+) more changes are not in the table, and no answer is shown, /.exec(markdown);
    expect(left).not.toBeNull();
    const rows = markdown.split('\n').filter((line) => /^\| (added|removed|changed) \|/.test(line));
    const rowsLeft = Number(left?.[1]);
    expect(rows.length + rowsLeft).toBe(1004);
    expect(rows.length).toBeGreaterThan(4);
    expect(markdown).toContain(`\n\n${cutRows(rowsLeft)}\n`);
    // It keeps as many rows as fit beside the room kept for the lines that say what is left out: one row more, as long
    // as the last shown, would not. All but the class have an answer.
    const table = markdown.length - (cutRows(rowsLeft).length + 2);
    expect(table).toBeLessThanOrEqual(60_000 - kept(1004, 1003));
    expect(table + (rows.at(-1)?.length ?? 0) + 1).toBeGreaterThan(60_000 - kept(1004, 1003));
    expect(rows.at(-1)).not.toContain('copy_0999');
    expect(markdown).not.toContain('<details>');
    expect(markdown).not.toContain('answers are left out');
    expect(markdown.trimEnd().endsWith('</sub>')).toBe(true);
  });

  /** A permission set that gains read on a component, under a name of its own. */
  const gaining = (at: number, component: string): Engine.AccessHolderChange => ({
    key: `PermissionSet:set_${String(at).padStart(2, '0')}` as Engine.AccessHolderChange['key'],
    type: 'PermissionSet',
    name: `Set_${String(at).padStart(2, '0')}`,
    change: 'changed',
    grants: [
      {
        key: component as Engine.AccessGrantChange['key'],
        type: 'CustomObject',
        change: 'changed',
        gained: ['read'],
        lost: [],
        component: null,
      },
    ],
    userPermissions: { gained: [], lost: [] },
  });

  it('lists at most 50 rows of access and 50 groups, and says that --json lists them all', async () => {
    reports.change = (report) => ({
      ...report,
      access: {
        ...report.access,
        outside: 2,
        notRead: 1,
        holders: Array.from({ length: 60 }, (_, at) => gaining(at, 'CustomObject:invoice__c')),
        groups: Array.from({ length: 55 }, (_, at) => ({
          key: `PermissionSetGroup:group_${String(at).padStart(2, '0')}` as Engine.AccessGroupChange['key'],
          name: `Group_${String(at).padStart(2, '0')}`,
          change: 'changed' as const,
          gained: [{ key: 'PermissionSet:set_00' as Engine.AccessGroupChange['key'], name: 'Set_00' }],
          lost: [],
        })),
      },
    });
    const shown = await orglens(dir, [...asking(), '--markdown', 'access.md']);
    expect(shown.code).toBe(0);
    const lines = shown.stdout.split('\n');
    expect(lines.filter((line) => /^PermissionSet +Set_\d\d /.test(line))).toHaveLength(50);
    expect(lines.filter((line) => /^Group_\d\d /.test(line))).toHaveLength(50);
    expect(lines).toContain('and 10 more: --json lists them all');
    expect(lines).toContain('and 5 more: --json lists them all');
    expect(lines).toContain(
      '2 grants and sets of groups that only an org holds are of components the repository does not define, which an org writes for every component it was read with: no difference.',
    );
    expect(lines).toContain(
      '1 grant, holder, group or set of a group is of what a side did not read, and not compared.',
    );
    const markdown = readFileSync(join(dir, 'access.md'), 'utf8');
    expect(markdown.split('\n').filter((line) => line.startsWith('| PermissionSet | `Set_'))).toHaveLength(50);
    expect(markdown.split('\n').filter((line) => line.startsWith('| `Group_'))).toHaveLength(50);
    expect(markdown).toContain(
      '\n\n10 rows of grants and user permissions are not listed here: `--json` lists them all.\n',
    );
    expect(markdown).toContain('\n\n5 groups are not listed here: `--json` lists them all.\n');
  });

  it('keeps the access of the Markdown within the size GitHub takes, after the table and before the answers', async () => {
    // 50 rows of components with long names: they alone are longer than a comment can be.
    reports.change = (report) => ({
      ...report,
      access: {
        ...report.access,
        holders: Array.from({ length: 50 }, (_, at) => gaining(at, `CustomObject:${'x'.repeat(1500)}_${String(at)}`)),
      },
    });
    const shown = await orglens(dir, [...asking(), '--markdown', 'access-large.md']);
    expect(shown.code).toBe(0);
    const markdown = readFileSync(join(dir, 'access-large.md'), 'utf8');
    expect(markdown.length).toBeLessThanOrEqual(60_000);
    // The table of the changes is whole, and the rows of access as many as fit.
    expect(markdown.split('\n').filter((line) => /^\| (added|removed|changed) \|/.test(line))).toHaveLength(4);
    const listed = markdown.split('\n').filter((line) => line.startsWith('| PermissionSet | `Set_'));
    expect(listed.length).toBeGreaterThan(10);
    expect(listed.length).toBeLessThan(50);
    expect(markdown).toContain(
      `\n\n${String(50 - listed.length)} rows of grants and user permissions are not listed here: \`--json\` lists them all.\n`,
    );
    // One row more would not fit. The answers come after the access, as many as fit beside it, from the first.
    expect(markdown.length + (listed.at(-1)?.length ?? 0) + 1).toBeGreaterThan(60_000 - kept(4, 3));
    const left = Number(/\n(\d+) answers? (?:is|are) left out, /.exec(markdown)?.[1]);
    expect(left).toBeGreaterThan(0);
    expect(markdown.split('\n<details>').length - 1 + left).toBe(3);
    expect(markdown.indexOf('<details>')).toBeGreaterThan(markdown.indexOf('rows of grants and user permissions are'));
  });

  it('says where the access is not compared, and claims no difference', async () => {
    reports.change = (report) => ({
      ...report,
      access: { ...report.access, holders: [], groups: [], compared: false, complete: false },
    });
    const shown = await orglens(dir, [...asking(), '--markdown', 'not-compared.md']);
    expect(named(shown.stdout)).toContain(
      '\nThe access of commit <head> is not held against commit <base>: a grant is a reference of the analysis, and what the analyses found is not compared.\n',
    );
    const markdown = named(readFileSync(join(dir, 'not-compared.md'), 'utf8'));
    expect(markdown).toContain(
      '\n### Access gained and lost\n\nThe access of commit `<head>` is not held against commit `<base>`: a grant is a reference of the analysis, and what the analyses found is not compared.\n',
    );
    for (const text of [shown.stdout, markdown]) expect(text).not.toContain('gains or loses access');
  });

  it('refuses a file for --markdown that cannot be written', async () => {
    const before = await orglensJson(dir, ['status']);
    const shown = await orglensJson(dir, [...asking(), '--markdown', join('no-such-folder', 'impact.md')]);
    expect([shown.code, shown.error?.code]).toEqual([2, 'USAGE']);
    expect(shown.error?.message).toContain('for --markdown cannot be written');
    // It is refused before any snapshot is taken, and so is a folder.
    const folder = await orglens(dir, [...asking(), '--markdown', '.']);
    expect([folder.code, folder.stdout]).toEqual([2, '']);
    expect(folder.stderr).toContain('The file . for --markdown cannot be written (EISDIR).');
    // A name that ends with a separator names a folder, even one that does not exist.
    const slash = await orglensJson(dir, [...asking(), '--markdown', `out${sep}`]);
    expect([slash.code, slash.error?.message]).toEqual([
      2,
      `The file out${sep} for --markdown cannot be written (EISDIR).`,
    ]);
    expect(existsSync(join(dir, 'out'))).toBe(false);
    // The files of OrgLens are not written over, whatever their case.
    for (const file of ['orglens.toml', join('sub', 'OrgLens.TOML'), join('.orglens', 'impact.md')]) {
      const own = await orglensJson(dir, [...asking(), '--markdown', file]);
      expect([own.code, own.error?.message]).toEqual([
        2,
        `The file ${file} for --markdown is a file of OrgLens: orglens.toml or a file in a folder .orglens.`,
      ]);
    }
    expect(readFileSync(join(dir, 'orglens.toml'), 'utf8')).toContain('[sources.project]');
    const after = await orglensJson(dir, ['status']);
    expect(after.data).toEqual(before.data);
  });

  it.skipIf(process.platform === 'win32')('refuses a link for --markdown that leads nowhere', async () => {
    symlinkSync(join(dir, 'no-such-folder', 'impact.md'), join(dir, 'dangling.md'));
    const shown = await orglensJson(dir, [...asking(), '--markdown', 'dangling.md']);
    expect([shown.code, shown.error?.message]).toEqual([
      2,
      'The file dangling.md for --markdown cannot be written (EEXIST).',
    ]);
  });

  it('ends with WORKSPACE_IO where the file cannot be written once the snapshots are taken', async () => {
    // The file is made a folder after it was found writable, as a full disk would fail the write.
    reports.change = (report) => {
      mkdirSync(join(dir, 'late.md'));
      return report;
    };
    const shown = await orglensJson(dir, [...asking(), '--markdown', 'late.md']);
    expect([shown.code, shown.error?.code]).toEqual([1, 'WORKSPACE_IO']);
    expect(shown.error?.message).toBe(
      'The file late.md for --markdown could not be written (EISDIR). The two snapshots are taken.',
    );
  });

  it('leaves the results reached through a call out of the Markdown with --no-calls, as out of the text', async () => {
    // 25 results more of the answer about the removed field, not through a call, so that it lists more than 20.
    reports.change = (report) => ({
      ...report,
      changes: report.changes.map((change) => {
        const { answer } = change;
        const direct = answer?.results.find((result) => !result.viaCalls);
        if (change.key !== 'CustomField:invoice__c.paid_date__c' || answer == null || direct === undefined)
          return change;
        const copies = Array.from({ length: 25 }, (_, at) => ({
          ...direct,
          key: `ApexClass:copy_${String(at)}` as typeof direct.key,
        }));
        return { ...change, answer: { ...answer, results: [...answer.results, ...copies] } };
      }),
    });
    // The options that change an answer are asked too, so that the command that lists the rest is seen to ask them.
    const args = ['impact', '--source', 'project', '--base', base, '--head', head, '--depth', '5'];
    const options = ['--min-confidence', 'probable', '--packages', '--no-calls'];
    const shown = await orglens(dir, [...args, ...options, '--markdown', 'no-calls.md']);
    expect(shown.code).toBe(0);
    const hidden = shown.stdout.split('\n').filter((line) => line.includes('reached through a call, and --no-calls'));
    expect(hidden.length).toBeGreaterThan(0);
    const markdown = readFileSync(join(dir, 'no-calls.md'), 'utf8');
    for (const line of hidden) expect(markdown.split('\n')).toContain(line);
    // No result that the text leaves out is in the section of its answer.
    const data = (await orglensJson(dir, [...args, ...options])).data as {
      changes: { key: string; answer: { results: { key: string; viaCalls: boolean }[] } | null }[];
    };
    const sections = markdown.split('\n<details>');
    let left = 0;
    for (const change of data.changes) {
      if (change.answer === null || change.answer.results.length === 0) continue;
      const section = sections.find((part) => part.includes(`<summary><code>${change.key}</code>`));
      expect(section).toBeDefined();
      for (const result of change.answer.results) {
        if (!result.viaCalls) continue;
        left += 1;
        expect(section).not.toContain(`| \`${result.key}\``);
      }
    }
    expect(left).toBeGreaterThan(0);
    // The command that lists the rest asks the same question, and judges a removed component on its delete.
    const more = markdown.split('\n').filter((line) => line.includes(' not listed here. '));
    expect(more.length).toBeGreaterThan(0);
    for (const line of more) {
      expect(line).toContain(
        ' --source project --depth 5 --min-confidence probable --packages --no-calls --change delete` lists',
      );
    }
  });

  it('writes the Markdown where --json is given too, and the JSON as without it', async () => {
    const args = ['impact', '--source', 'project', '--base', base, '--head', head, '--depth', '1'];
    const without = await orglensJson(dir, args);
    const shown = await orglensJson(dir, [...args, '--markdown', 'json.md']);
    expect([shown.ok, shown.code]).toEqual([true, 0]);
    // The snapshots of the second run are new ones.
    expect(stable(shown.data).replace(/"id": \d+/g, '"id": 0')).toBe(
      stable(without.data).replace(/"id": \d+/g, '"id": 0'),
    );
    expect(readFileSync(join(dir, 'json.md'), 'utf8')).toMatch(/^## What refers to the changes\n/);
  });

  it('writes the Markdown where the second commit changes nothing', async () => {
    const shown = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      head,
      '--head',
      head,
      '--markdown',
      'same.md',
    ]);
    expect(shown.code).toBe(0);
    expect(named(readFileSync(join(dir, 'same.md'), 'utf8')).replaceAll(cliVersion(), '<version>')).toBe(
      '## What refers to the changes\n\nFrom commit `<head>` to commit `<head>` of `project`, by OrgLens <version>.\nThe second commit adds, removes and changes no component.\n',
    );
  });

  it('keeps what a name or a path holds from ending a line, a cell or a span of code in the Markdown', async () => {
    reports.change = (report) => {
      const field = report.changes.find((change) => change.key === 'CustomField:invoice__c.paid_date__c');
      const first = field?.answer?.results[0];
      if (field?.answer == null || first === undefined) throw new Error('The report has no result about the field.');
      // 21 results, of which one is not listed, and the first with a name and a path no metadata has.
      const odd = {
        ...first,
        key: 'ApexClass:a|b`c' as typeof first.key,
        reference: { ...first.reference, file: 'force-app/x\n\n## Injected\n|`y`.cls' },
      };
      const results = [odd, ...field.answer.results.slice(1, 21)];
      const answer = { ...field.answer, results, beyondLimit: 0 };
      const key = 'CustomField:invoice__c.a<b>&c__c' as typeof field.key;
      return { ...report, changes: [{ ...field, key, answer }] };
    };
    const shown = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--markdown',
      'odd.md',
    ]);
    expect(shown.code).toBe(0);
    const lines = readFileSync(join(dir, 'odd.md'), 'utf8').split('\n');
    expect(lines).not.toContain('## Injected');
    const row = lines.find((line) => line.includes('``ApexClass:a\\|b`c``'));
    expect(row).toMatch(/^\| refused \| \d+ \| ``ApexClass:a\\\|b`c`` \| /);
    expect(row).toContain(' | ``force-app/x\ufffd\ufffd## Injected\ufffd\\|`y`.cls:');
    expect(lines).toContain(
      '<summary><code>CustomField:invoice__c.a&lt;b&gt;&amp;c__c</code>: 21 components refer to it</summary>',
    );
    expect(lines).toContain(
      '1 more is not listed here. `orglens impact "CustomField:invoice__c.a<b>&c__c" --source project --change delete` lists it in a snapshot of commit `' +
        base.slice(0, 10) +
        '`, such as `orglens snapshot project --ref ' +
        base.slice(0, 10) +
        '` takes.',
    );
  });

  it('says where an answer stops at its depth, and suggests a command that asks the same question', async () => {
    const shown = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--depth',
      '1',
      '--min-confidence',
      'probable',
      '--limit',
      '2',
      '--markdown',
      'depth.md',
    ]);
    expect(shown.code).toBe(0);
    const lines = shown.stdout.trimEnd().split('\n');
    expect(lines).toContain('The answer stops at depth 1, and references lead further.');
    // The Markdown says it of the same answer.
    expect(readFileSync(join(dir, 'depth.md'), 'utf8')).toContain(
      'The answer stops at depth 1, and references lead further.',
    );
    // The snapshot of the commit is a new one, whose number depends on the tests before.
    expect(lines.at(-1)).toMatch(
      /^What an answer does not cover is shown in full where the change is asked about alone, as: orglens impact "ApexClass:invoicepricing#method:discount\(account\)" --source project --snapshot \d+ --depth 1 --min-confidence probable --limit 2$/,
    );
  });
});
