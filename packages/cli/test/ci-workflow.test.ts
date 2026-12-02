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

  it('lets only the job that runs no code of npm write on pull requests', () => {
    expect(workflow.permissions).toEqual({});
    const { impact, comment } = workflow.jobs;
    expect(Object.keys(workflow.jobs)).toEqual(['impact', 'comment']);
    expect(impact?.permissions).toEqual({ contents: 'read' });
    expect(comment?.permissions).toEqual({ contents: 'read', 'pull-requests': 'write' });
    // The job that writes runs nothing but actions of GitHub and `gh`.
    expect(comment?.needs).toBe('impact');
    for (const step of comment?.steps ?? []) {
      if (step.run !== undefined) expect(step.run.trim()).toMatch(/^gh pr comment /);
    }
  });

  it('stops the run of an older push to the same pull request, and not a copy of the workflow', () => {
    expect(workflow.concurrency).toEqual({
      group: '${{ github.workflow }}-${{ github.event.pull_request.number }}',
      'cancel-in-progress': true,
    });
  });

  it('uses each action at the commit of a release, and keeps no credentials of the checkout', () => {
    const actions = steps.flatMap((step) => (step.uses === undefined ? [] : [step.uses]));
    expect(actions.map((action) => action.slice(0, action.indexOf('@')))).toEqual([
      'actions/checkout',
      'actions/setup-node',
      'actions/upload-artifact',
      'actions/download-artifact',
    ]);
    for (const action of actions) {
      expect(action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
      // The comment after each commit names its release.
      const named = `${action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} # v\\d+\\.\\d+\\.\\d+\\n`;
      expect(text).toMatch(new RegExp(named));
    }
    // The checkout takes the commit that would merge the pull request, with its two parents.
    const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@') === true);
    expect(checkout?.with).toEqual({ path: 'project', 'fetch-depth': 2, 'persist-credentials': false });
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
    const same = 'github.event.pull_request.head.repo.full_name == github.repository';
    const ask = stepThatRuns('orglens impact');
    expect(ask.run).toContain('orglens impact --base HEAD^1 --head HEAD --markdown impact.md');
    const { impact, comment } = workflow.jobs;
    const after = impact?.steps.slice(impact.steps.indexOf(ask) + 1) ?? [];
    // Every step after the question runs only on one of the two conditions.
    expect(after.map((step) => [step.if, step.uses?.slice(0, step.uses.indexOf('@')) ?? step.run?.trim()])).toEqual([
      [same, 'actions/upload-artifact'],
      ['github.event.pull_request.head.repo.full_name != github.repository', 'cat impact.md >> "$GITHUB_STEP_SUMMARY"'],
    ]);
    expect(after[0]?.with).toEqual({
      name: 'orglens-impact',
      path: 'impact.md',
      'if-no-files-found': 'error',
      'retention-days': 1,
      overwrite: true,
    });
    // The second job runs on the same condition, takes the file and posts it.
    expect(comment?.if).toBe(same);
    expect(comment?.steps.map((step) => step.uses?.slice(0, step.uses.indexOf('@')) ?? step.run?.trim())).toEqual([
      'actions/download-artifact',
      'gh pr comment "$NUMBER" --repo "$GITHUB_REPOSITORY" --body-file impact.md',
    ]);
    expect(comment?.steps[0]?.with).toEqual({ name: 'orglens-impact' });
  });
});
