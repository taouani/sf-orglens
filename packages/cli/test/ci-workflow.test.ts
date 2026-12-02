/**
 * The workflow of GitHub Actions in `docs/ci.md` (decision record 0121): what it runs on, what its token may do, and
 * what it runs. The package smoke test runs its steps with the packed build (`scripts/pack-smoke.mjs`).
 */
import { describe, expect, it } from 'vitest';
import { ciWorkflow, type WorkflowStep } from './helpers/ci-workflow.ts';

const { text, workflow } = ciWorkflow();
const jobs = Object.values(workflow.jobs);
const steps: readonly WorkflowStep[] = jobs.flatMap((job) => job.steps);
const runs = steps.flatMap((step) => (step.run === undefined ? [] : [step.run]));

/** The step whose script holds the text. There has to be exactly one. */
function stepThatRuns(part: string): WorkflowStep {
  const found = steps.filter((step) => step.run?.includes(part) === true);
  expect(found, part).toHaveLength(1);
  return found[0] ?? {};
}

describe('the workflow of docs/ci.md', () => {
  it('runs on pull requests only, never with the rights of the repository', () => {
    expect(workflow.on).toEqual({ pull_request: null });
    expect(text).not.toContain('pull_request_target');
    expect(text).not.toContain('workflow_run');
  });

  it('may read the repository and write on pull requests, and nothing more', () => {
    expect(workflow.permissions).toEqual({ contents: 'read', 'pull-requests': 'write' });
    for (const job of jobs) expect(job.permissions).toBeUndefined();
  });

  it('uses each action at the commit of a release, and keeps no credentials of the checkout', () => {
    const actions = steps.flatMap((step) => (step.uses === undefined ? [] : [step.uses]));
    expect(actions.map((action) => action.slice(0, action.indexOf('@')))).toEqual([
      'actions/checkout',
      'actions/setup-node',
    ]);
    for (const action of actions) expect(action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    // The comment after each commit names its release.
    expect(text).toMatch(/actions\/checkout@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/);
    expect(text).toMatch(/actions\/setup-node@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/);
    const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@') === true);
    expect(checkout?.with).toMatchObject({ 'persist-credentials': false, 'fetch-depth': 2 });
  });

  it('installs a version of OrgLens that it names', () => {
    const install = stepThatRuns('npm install');
    expect(install.run?.trim()).toMatch(/^npm install --global (?:--[\w-]+ )*sf-orglens@\d+\.\d+\.\d+(?:-[\w.]+)?$/);
  });

  it('needs no secret, and puts no expression into a script', () => {
    expect(text).not.toMatch(/secrets\./);
    for (const run of runs) expect(run).not.toContain('${{');
  });

  it('asks about the changes and posts the answer where the token can write, else writes it into the summary', () => {
    const ask = stepThatRuns('orglens impact');
    expect(ask.run).toContain('orglens impact --base HEAD^1 --head HEAD --markdown "$RUNNER_TEMP/impact.md"');
    const post = stepThatRuns('gh pr comment');
    expect(post.if).toBe('github.event.pull_request.head.repo.full_name == github.repository');
    expect(post.run).toContain('--body-file "$RUNNER_TEMP/impact.md"');
    const summary = stepThatRuns('$GITHUB_STEP_SUMMARY');
    expect(summary.if).toBe('github.event.pull_request.head.repo.full_name != github.repository');
    expect(summary.run).toContain('"$RUNNER_TEMP/impact.md"');
    // Every step after the question runs only on one of the two conditions.
    expect(steps.slice(steps.indexOf(ask) + 1)).toEqual([post, summary]);
  });
});
