/**
 * The test org of the project, for the steps of the live-org workflow that
 * do more than log in: a real Developer Edition org that holds nothing but
 * the fixture project (`docs/live-org-setup.md`).
 *
 * These tools are part of the test tree of the engine. Like a test, they
 * may import the Salesforce libraries and the layers of the engine, which
 * a client may not. They run from source with Node.js itself.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { OrgSource } from '../../src/core/config/config.ts';
import { isEngineError } from '../../src/core/errors.ts';
import type { PublicLog } from './public-log.ts';

const ROOT = join(import.meta.dirname, '../../../..');
/** The package directory of the fixture project. */
export const FIXTURE_PROJECT = join(ROOT, 'fixtures/billing-sfdx');
export const FIXTURE_DIR = join(FIXTURE_PROJECT, 'force-app');
/** The newest version of the answer key of the fixture project. */
const KEY_VERSION = 5;

/** The name of the source the test org is declared as. It gives the variables of the login their names. */
export const SOURCE_NAME = 'test-org';
export const SOURCE: OrgSource = {
  name: SOURCE_NAME,
  kind: 'org',
  description: null,
  orgId: null,
  loginUrl: null,
  excludeTypes: [],
};

/**
 * The orgs a tool logs in to with a key, by the name of the source each is declared as: what the lines call it, the
 * start of the names of the variables of its login, and of the secrets of the environment `live-org` they come from.
 * The Dev Hub is the org that scratch orgs are created from (decision records 0147 and 0181).
 */
export const KEYED_ORGS = {
  'test-org': { name: 'the test org', variables: 'ORGLENS_JWT_TEST_ORG_', secrets: 'ORGLENS_TEST_ORG_' },
  'dev-hub': { name: 'the Dev Hub', variables: 'ORGLENS_JWT_DEV_HUB_', secrets: 'ORGLENS_DEV_HUB_' },
} as const;
export type KeyedOrg = keyof typeof KEYED_ORGS;

/** The variables of the login with a key of an org, and the secret of the environment `live-org` each one comes from. */
const settingsOf = (org: KeyedOrg): { variable: string; secret: string }[] => {
  const { variables, secrets } = KEYED_ORGS[org];
  return [
    { variable: `${variables}LOGIN_URL`, secret: `${secrets}LOGIN_URL` },
    { variable: `${variables}USERNAME`, secret: `${secrets}USERNAME` },
    { variable: `${variables}CLIENT_ID`, secret: `${secrets}CLIENT_ID` },
    { variable: `${variables}KEY`, secret: `${secrets}JWT_KEY` },
  ];
};

type Environment = Readonly<Record<string, string | undefined>>;

/**
 * The environment a tool logs in to an org with: the variables of the login of that org and nothing else of
 * OrgLens. Returns `undefined`, and says why, if a secret is missing. The words of the settings are never printed
 * from then on.
 */
export function loginEnvironment(
  log: PublicLog,
  env: Environment = process.env,
  org: KeyedOrg = 'test-org',
): Environment | undefined {
  const settings = settingsOf(org);
  const missing = settings.filter(({ variable }) => (env[variable] ?? '').trim() === '');
  const { name, variables } = KEYED_ORGS[org];
  if (missing.length > 0) {
    log.fail([
      `${name.charAt(0).toUpperCase()}${name.slice(1)} was not logged in to: secrets are missing.`,
      `Not set in the environment "live-org": ${missing.map(({ secret }) => secret).join(', ')}.`,
      'docs/live-org-setup.md says how they are set.',
    ]);
    return undefined;
  }
  const own: Record<string, string | undefined> = {};
  for (const [variable, value] of Object.entries(env)) if (!/^ORGLENS_/i.test(variable)) own[variable] = value;
  for (const { variable } of settings) own[variable] = env[variable];
  log.forbid(env[`${variables}LOGIN_URL`], env[`${variables}USERNAME`], env[`${variables}CLIENT_ID`]);
  return own;
}

/** What stopped a tool, in lines that may be printed: the codes of an engine error, and no message. */
export function failureLines(log: PublicLog, what: string, error: unknown): string[] {
  if (!isEngineError(error)) {
    // The Salesforce library names an error it wraps by the code of Salesforce, such as `LIMIT_EXCEEDED`.
    const name = error instanceof Error ? (log.name(error.name) ?? log.code(error.name)) : null;
    return [`${what}: an error that is not one of OrgLens (${name ?? 'not shown'}). Its message is not shown here.`];
  }
  const details = error.details ?? {};
  const reason = log.code(details['reason']);
  const lines = [`${what}: ${log.code(error.code) ?? 'unknown error'}${reason === null ? '' : ` (${reason})`}.`];
  const said = log.code(details['code']);
  if (said !== null) lines.push(`Code of Salesforce: ${said}`);
  const network = log.code(details['network']);
  if (network !== null) lines.push(`Network: ${network}`);
  if (typeof details['snapshot'] === 'number') lines.push(`Unfinished snapshot: #${String(details['snapshot'])}`);
  lines.push('The message is not shown here. docs/cli.md lists the codes.');
  return lines;
}

/** One component of the fixture project. */
export interface FixtureComponent {
  readonly type: string;
  readonly fullName: string;
}

/** One reference of the answer key of the fixture project. */
interface KeyedReference {
  readonly to: string;
  readonly via: string;
  readonly kind: string;
  /** `confirmed` where the key says nothing. */
  readonly tier?: string;
  readonly stretch?: boolean;
  /** The roadmap phase whose analyser must find the reference, where it is not the phase of its file. */
  readonly phase?: number;
}

/** The answer key of the fixture project, as far as the tools read it (`fixtures/README.md` has the format). */
export interface AnswerKey {
  readonly components?: Readonly<Record<string, readonly string[]>>;
  /** Keys of targets that Salesforce provides. */
  readonly standard?: readonly string[];
  /** Keys of fields that nothing in the project refers to. */
  readonly unreferenced?: readonly string[];
  readonly references?: readonly {
    readonly file: string;
    /** The roadmap phase whose analyser must find the references of the file. */
    readonly phase?: number;
    readonly members: readonly { readonly from: string; readonly refs: readonly KeyedReference[] }[];
  }[];
}

/** The newest answer key, or an older version of it (`fixtures/expected/answer-key.v<version>.yaml`). */
export function answerKey(version: number = KEY_VERSION): AnswerKey {
  return parse(readFileSync(join(ROOT, `fixtures/expected/answer-key.v${String(version)}.yaml`), 'utf8')) as AnswerKey;
}

/** The components of the fixture project, as its answer key lists them. */
export function fixtureComponents(): FixtureComponent[] {
  return Object.entries(answerKey().components ?? {}).flatMap(([type, names]) =>
    names.map((fullName) => ({ type, fullName })),
  );
}

/** The files of the fixture project below its package directory, as a snapshot names them: `classes/Foo.cls`. */
export function fixtureFiles(): Map<string, Buffer> {
  const base = join(FIXTURE_DIR, 'main/default');
  const files = new Map<string, Buffer>();
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, `${prefix}${name}/`);
      else files.set(`${prefix}${name}`, readFileSync(path));
    }
  };
  if (existsSync(base)) walk(base, '');
  return files;
}
