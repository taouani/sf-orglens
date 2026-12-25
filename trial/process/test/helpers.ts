/** What the tests share: a workspace with both projects for development, and keys and reports made by hand. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openWorkspace } from '../../../packages/engine/src/api/workspace.ts';
import { createRepo } from '../../../packages/engine/test/helpers/git-repo.ts';
import { readAnswerKey, type AnswerKey } from '../src/answer-key.ts';
import type { ListedProcess, Outcome, ProcessReport, Start, Variant } from '../src/report.ts';

const REPOSITORY = join(import.meta.dirname, '../../..');
const PROJECTS = {
  'waiver-sfdx': join(REPOSITORY, 'trial/process/fixture/waiver-sfdx'),
  'billing-sfdx': join(REPOSITORY, 'fixtures/billing-sfdx'),
} as const;

/** The path of the key of a project for development. */
export const keyPath = (project: keyof typeof PROJECTS): string =>
  join(REPOSITORY, 'trial/process/fixture/keys', `${project}.yaml`);

export const keyOf = (project: keyof typeof PROJECTS): AnswerKey =>
  readAnswerKey(project, readFileSync(keyPath(project), 'utf8')).key;

export const temporaryFolder = (): string => mkdtempSync(join(tmpdir(), 'orglens-process-'));

export const remove = (folder: string): void => {
  // On Windows a database file can stay locked for a moment after it is closed.
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
};

/** A workspace in a new folder, with a snapshot of each project for development, read from a repository of its own. */
export async function developmentWorkspace(): Promise<{ root: string; errors: string[] }> {
  const root = temporaryFolder();
  const sources = ['schema_version = 1'];
  for (const [name, project] of Object.entries(PROJECTS)) {
    const repo = createRepo(join(root, name));
    cpSync(project, repo.dir, { recursive: true });
    repo.commit();
    sources.push(`[sources.${name}]`, 'kind = "git"', `repo = "${name}"`);
  }
  writeFileSync(join(root, 'orglens.toml'), `${sources.join('\n')}\n`);
  const workspace = await openWorkspace({ root, env: {} });
  const errors: string[] = [];
  for (const name of Object.keys(PROJECTS)) {
    const { snapshot, issues } = await workspace.snapshot(name);
    if (snapshot.status !== 'complete') errors.push(`${name} is ${snapshot.status}`);
    errors.push(...issues.filter(({ severity }) => severity === 'error').map(({ message }) => `${name}: ${message}`));
  }
  return { root, errors };
}

/** A start at a component. */
export const start = (kind: Start['kind'], component: string): Start => ({ kind, component, who: {}, at: [] });

/** An outcome, written as `Object.Field=Value`. With no value after the sign, the value is no literal. */
function outcome(text: string): Outcome {
  const [, object = '', field = '', value = ''] = /^([^.]+)\.([^=]+)=(.*)$/.exec(text) ?? [];
  return { object, field, value: value === '' ? null : value, checkable: value !== '', tier: 'confirmed', at: [] };
}

export const variant = (key: string, selects: Record<string, string>, path: string[] = []): Variant => ({
  key,
  selects,
  path,
  from: 'made by hand',
  at: [],
});

/** A listed process with the parts a test is about. The others are empty. */
export const listed = (
  parts: Pick<ListedProcess, 'key' | 'mainRecord'> & Partial<Omit<ListedProcess, 'outcomes'>> & { outcomes?: string[] },
): ListedProcess => ({
  name: parts.key,
  starts: [],
  steps: [],
  branches: [],
  variants: [],
  tier: 'confirmed',
  evidence: [],
  unknowns: [],
  ...parts,
  outcomes: (parts.outcomes ?? []).map(outcome),
});

export const reportOf = (processes: ListedProcess[], more: Partial<ProcessReport> = {}): ProcessReport => ({
  schema: 'process-report/0-trial',
  finder: 'flows',
  apex: true,
  processes,
  housekeeping: [],
  ...more,
});
