/**
 * The history of commits over the fixture project (`fixtures/history/history.yaml`): it is read strictly, its edits
 * and deletes must fit the files of their parents, and it is written into a Git repository as it says. What each
 * commit changes is held against answer key v4 in `fixture-key.test.ts`.
 */
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { HISTORY_DIR, parseHistory, readHistory, treesOf, writeHistory } from './helpers/fixture-history.ts';
import { tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(() => {
  temp.cleanUp();
});

/** The id Git gives a file of these bytes. */
const blobId = (bytes: Buffer): string =>
  createHash('sha1')
    .update(`blob ${String(bytes.length)}\0`)
    .update(bytes)
    .digest('hex');

const AMOUNT = 'force-app/main/default/objects/Invoice__c/fields/Amount__c.field-meta.xml';

describe('the history of the fixture project', () => {
  it('is read strictly: every field is known, and every commit names an earlier one and changes something', () => {
    const history = [
      'commits:',
      '  - { name: one, parent: base, message: One, files: true, color: red }',
      '  - { name: one, parent: base, message: Again, delete: [a] }',
      '  - { name: three, parent: four, message: Three, delete: [a] }',
      '  - { name: four, parent: base, message: Four, files: false }',
      '  - { name: five, parent: base, message: Five, edit: [{ file: a, old: b, new: c, at: 1 }] }',
      '  - { name: six, parent: base, message: "" , delete: [a] }',
      '  - { name: main, parent: base, message: Main, delete: [a] }',
      '  - { name: Big_Name, parent: base, message: Big, edit: [{ file: a, old: b, new: b }] }',
      'more: true',
    ].join('\n');
    expect(() => parseHistory(history)).toThrow(
      [
        'The history has 11 problem(s):',
        'history: unknown field "more".',
        'commits[0]: unknown field "color".',
        'commits[1]: the name one is taken.',
        'commits[2]: the parent four is no earlier commit.',
        'commits[3].files: only true is allowed.',
        'commits[3]: the commit changes nothing.',
        'commits[4].edit[0]: unknown field "at".',
        'commits[5].message: a text is expected.',
        'commits[6]: the name main is no name of a branch: small letters, digits and hyphens, not main.',
        'commits[7]: the name Big_Name is no name of a branch: small letters, digits and hyphens, not main.',
        'commits[7].edit[0]: the edit changes nothing.',
      ].join('\n'),
    );
  });

  it('refuses an edit whose text is not in its file exactly once, and a delete of what the parent does not hold', () => {
    const commits = parseHistory(
      [
        'commits:',
        '  - name: twice',
        '    parent: base',
        '    message: An edit of a text that stands in the file twice',
        `    edit: [{ file: ${AMOUNT}, old: Amount, new: Sum }]`,
        '  - name: gone',
        '    parent: base',
        '    message: A delete, then an edit of what it deleted',
        `    delete: [${AMOUNT}]`,
        `    edit: [{ file: ${AMOUNT}, old: Amount, new: Sum }]`,
        '  - name: twice-gone',
        '    parent: gone',
        '    message: A delete of a file the parent no longer holds, and files that are not there',
        `    delete: [${AMOUNT}, force-app/main/default/objects/Nothing__c]`,
        '    files: true',
        '  - name: overlap',
        '    parent: base',
        '    message: An edit of a text whose two places overlap',
        // Two spaces stand three times in each indent of four: at its first, second and third space.
        `    edit: [{ file: ${AMOUNT}, old: "  ", new: " " }]`,
      ].join('\n'),
    );
    expect(() => treesOf(commits)).toThrow(
      [
        'The history has 6 problem(s):',
        `twice: the edit of ${AMOUNT} finds its text 2 times.`,
        `gone: the edit of ${AMOUNT} finds its text 0 times.`,
        `twice-gone: ${AMOUNT} is not in gone.`,
        'twice-gone: force-app/main/default/objects/Nothing__c is not in gone.',
        'twice-gone: the folder of its files is not there.',
        `overlap: the edit of ${AMOUNT} finds its text 18 times.`,
      ].join('\n'),
    );
  });

  it('has a folder of files for exactly the commits that write files', () => {
    const folders = readdirSync(HISTORY_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(folders).toEqual(
      readHistory()
        .filter((commit) => commit.files)
        .map((commit) => commit.name)
        .sort(),
    );
  });

  it('is written as a branch for each commit, made from its parent, that holds exactly the files of the commit', () => {
    const commits = readHistory();
    const trees = treesOf(commits);
    const dir = temp.next();
    const { repo, ids } = writeHistory(dir);
    const git = (...args: string[]): string => repo.git(...args);
    expect([...ids.keys()]).toEqual(['base', ...commits.map((commit) => commit.name)]);
    expect(git('rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(git('rev-parse', 'main')).toBe(ids.get('base'));
    for (const [name, id] of ids) {
      const files = git('ls-tree', '-r', '--full-tree', id)
        .split('\n')
        .map((line) => {
          const [, , blob, path] = /^(\d+) blob ([0-9a-f]+)\t(.+)$/.exec(line) ?? [];
          return `${path ?? line} ${blob ?? ''}`;
        });
      const expected = [...(trees.get(name) ?? [])].map(([path, bytes]) => `${path} ${blobId(bytes)}`);
      expect(files, name).toEqual(expected);
      if (name === 'base') {
        expect(git('rev-list', '--count', id), name).toBe('1');
        continue;
      }
      const commit = commits.find((one) => one.name === name);
      expect(git('rev-parse', name), name).toBe(id);
      expect(git('rev-parse', `${id}^`), name).toBe(ids.get(commit?.parent ?? ''));
      expect(git('log', '-1', '--format=%s', id), name).toBe(commit?.message);
    }
  });
});
