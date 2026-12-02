import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

/**
 * The workflow of GitHub Actions that `docs/ci.md` shows (decision record 0121). The test of the workflow reads it
 * here, and so does the package smoke test (`scripts/pack-smoke.mjs`), which runs its steps with the packed build.
 */

/** A step of the workflow, with what the tests read of it. */
export interface WorkflowStep {
  readonly name?: string;
  readonly uses?: string;
  readonly with?: Readonly<Record<string, unknown>>;
  readonly if?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly run?: string;
}

/** A job of the workflow. */
interface WorkflowJob {
  readonly 'runs-on'?: unknown;
  readonly needs?: string;
  readonly if?: string;
  readonly permissions?: unknown;
  readonly steps: readonly WorkflowStep[];
}

/** The workflow, as its block of YAML says it. */
export interface Workflow {
  readonly name?: string;
  readonly on?: unknown;
  readonly concurrency?: unknown;
  readonly permissions?: unknown;
  readonly jobs: Readonly<Record<string, WorkflowJob>>;
}

/** The page the workflow is on. */
const CI_PAGE = fileURLToPath(new URL('../../../../docs/ci.md', import.meta.url));

/**
 * The one block of YAML of the page, as text and read. A page with no such block or more than one is an error, so that
 * the test never reads another block than the one a user copies.
 */
export function ciWorkflow(page: string = CI_PAGE): { readonly text: string; readonly workflow: Workflow } {
  const markdown = readFileSync(page, 'utf8');
  const blocks = [...markdown.matchAll(/^```yaml\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? '');
  const [text, ...more] = blocks;
  if (text === undefined || more.length > 0) {
    throw new Error(`${page} has ${String(blocks.length)} blocks of YAML, and is to have one.`);
  }
  return { text, workflow: parse(text) as Workflow };
}
