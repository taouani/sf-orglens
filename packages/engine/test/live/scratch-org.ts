/**
 * A scratch org of the Dev Hub, for a step of the live-org workflow (decision records 0181, 0182 and 0186): created with
 * a definition, logged in to, handed to the step, and deleted at the end, also after a failure.
 *
 * The Dev Hub is logged in to with its key, as the test org is. The scratch org is created by the Salesforce library as
 * the Salesforce CLI creates one (`scratchOrgCreate` of `@salesforce/core`), with the app of Salesforce for the signup
 * (`PlatformCLI`), as the external client app of the Dev Hub does not reach a scratch org (decision record 0181). It is
 * asked for one day, without a namespace, and the library waits 20 minutes at most for it. The library keeps its login
 * of the scratch org in a home folder of the step's own, which is deleted at the end, and the step logs in with it. For
 * the delete the Dev Hub is logged in to again, as the session of the first login can have expired while the step
 * worked. If the step is stopped from outside, the org ends with its day. Record 0182 lists what the library asks the
 * two orgs on the way.
 *
 * What is printed: how long each part took, the stages of the creation that the library names, from a list of seven,
 * the code of a failed signup where the library names one (`signupCode`), and whether the org was deleted. No name of
 * the Dev Hub, of the scratch org or of their users.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OrgSource } from '../../src/core/config/config.ts';
import { loadCore } from '../../src/sources/library.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, loginEnvironment } from './test-org.ts';

/** How long the Salesforce library may take to create the org and send it the settings of the definition. */
const CREATE_MINUTES = 20;
/** The longest a scratch org may live, in days, if nothing deletes it. One is the least the Dev Hub takes. */
const DURATION_DAYS = 1;
/** How long work that was not waited for may still take to end after the org is deleted. */
const ABANDONED_MS = 60_000;

/** The app of Salesforce the signup of a scratch org can use, and where it sends the login (decision record 0181). */
const SIGNUP_APP = {
  SF_SCRATCH_SIGNUP_CONNECTED_APP: 'PlatformCLI',
  SF_SCRATCH_SIGNUP_CALLBACK_URL: 'http://localhost:1717/OauthRedirect',
};

/** The Dev Hub, as the source whose name gives the variables of its login their names. */
const DEV_HUB: OrgSource = {
  name: 'dev-hub',
  kind: 'org',
  description: null,
  orgId: null,
  loginUrl: null,
  excludeTypes: [],
};
/** The scratch org, as a source of the workspace of a step. It is logged in to with the login the library saved. */
export const SCRATCH_NAME = 'scratch-org';
const SCRATCH: OrgSource = { ...DEV_HUB, name: SCRATCH_NAME };

export type Json = Readonly<Record<string, unknown>>;
export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a step asks the Dev Hub to do. A test hands in its own. */
export interface ScratchOrgs {
  /**
   * Creates a scratch org with the definition and returns the user it was signed up with, of whom the Salesforce
   * library saved a login in the home folder of the process. `signedUp` is told that user as soon as the Dev Hub names
   * it, also where the creation fails after that, so that the org can be deleted, and `stage` the stages of the
   * library as they come.
   */
  create(
    hub: OrgSession,
    definition: Json,
    apiVersion: string | null,
    signedUp: (username: string) => void,
    stage: (stage: string) => void,
  ): Promise<string>;
  /** Deletes the scratch org of that user: `deleted`, or `none` where the Dev Hub has no active scratch org of it. */
  remove(hub: OrgSession, username: string): Promise<'deleted' | 'none'>;
}

/**
 * A length of time as the Salesforce library reads it when it creates a scratch org: `minutes` and `milliseconds`
 * (`scratchOrgCreate` and `pollForScratchOrgInfo` of `@salesforce/core` 9.6.0, which does not export its class).
 */
type Wait = NonNullable<Parameters<Awaited<ReturnType<typeof loadCore>>['scratchOrgCreate']>[0]['wait']>;
const minutes = (count: number): Wait => ({ minutes: count, milliseconds: count * 60_000 }) as unknown as Wait;

/** The stages the library reports while it creates a scratch org, which may be printed. */
const STAGES: ReadonlySet<string> = new Set([
  'prepare request',
  'send request',
  'wait for org',
  'available',
  'authenticate',
  'deploy settings',
  'done',
]);

/** The Salesforce library, as `sources/library.ts` loads it. */
type CoreLibrary = Awaited<ReturnType<typeof loadCore>>;

/**
 * Creates a scratch org through the Salesforce library, as `sf org create scratch` does. A test hands in a stand-in of
 * the library as `library`.
 */
export async function createScratchOrg(
  hub: OrgSession,
  definition: Json,
  apiVersion: string | null,
  signedUp: (username: string) => void,
  stage: (stage: string) => void,
  library?: CoreLibrary,
): Promise<string> {
  const core = library ?? (await loadCore());
  // The session of the login with the key, for an org the library takes as a Dev Hub without asking the org, with the
  // version of the API the login found, so that the library does not ask the org for its versions again.
  const authInfo = await core.AuthInfo.create({
    accessTokenOptions: {
      accessToken: hub.connection.accessToken ?? '',
      instanceUrl: hub.instanceUrl,
      loginUrl: hub.instanceUrl,
      username: hub.username,
      orgId: hub.orgId,
      isDevHub: true,
      namespacePrefix: null,
      instanceApiVersion: hub.apiVersion,
      instanceApiVersionLastRetrieved: new Date().toISOString(),
    },
  });
  const connection = await core.Connection.create({ authInfo, connectionOptions: { version: hub.apiVersion } });
  const hubOrg = await core.Org.create({ connection });
  const before = Object.fromEntries(Object.keys(SIGNUP_APP).map((name) => [name, process.env[name]]));
  const lifecycle = core.Lifecycle.getInstance();
  try {
    Object.assign(process.env, SIGNUP_APP);
    lifecycle.on(core.scratchOrgLifecycleEventName, (event: { stage?: unknown; scratchOrgInfo?: unknown }) => {
      if (typeof event.stage === 'string') stage(event.stage);
      const user = isObject(event.scratchOrgInfo) ? event.scratchOrgInfo['SignupUsername'] : undefined;
      if (typeof user === 'string' && user !== '') signedUp(user);
      return Promise.resolve();
    });
    const result = await core.scratchOrgCreate({
      hubOrg,
      orgConfig: definition,
      durationDays: DURATION_DAYS,
      nonamespace: true,
      noancestors: true,
      wait: minutes(CREATE_MINUTES),
      ...(apiVersion === null ? {} : { apiversion: apiVersion }),
      tracksSource: false,
      setDefault: false,
    });
    const username = result.username ?? result.scratchOrgInfo?.SignupUsername;
    if (typeof username !== 'string' || username === '') throw new Error('The library named no user of the org.');
    signedUp(username);
    return username;
  } finally {
    lifecycle.removeAllListeners(core.scratchOrgLifecycleEventName);
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
  }
}

/** A user name that can stand in quotes in a query: letters, digits and `._%+-`, an `@` and a domain. */
const USERNAME_FORM = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/;

/**
 * Deletes the scratch org of a user through the Dev Hub, as `sf org delete scratch` does: the record
 * `ActiveScratchOrg` the Dev Hub holds of it, found by the user it was signed up with, is deleted.
 */
export async function removeScratchOrg(hub: OrgSession, username: string): Promise<'deleted' | 'none'> {
  if (!USERNAME_FORM.test(username))
    throw new Error('The user of the scratch org has no form that can stand in a query.');
  const answer = await hub.connection.query(`SELECT Id FROM ActiveScratchOrg WHERE SignupUsername = '${username}'`);
  const ids = answer.records
    .map((record: Record<string, unknown>) => record['Id'])
    .filter((id): id is string => typeof id === 'string');
  if (ids.length === 0) return 'none';
  for (const id of ids) {
    const result = (await hub.connection.sobject('ActiveScratchOrg').destroy(id)) as { success?: unknown };
    if (result.success !== true) throw new Error('The Dev Hub did not delete the scratch org.');
  }
  return 'deleted';
}

/** The scratch orgs of the Dev Hub, through the Salesforce library. */
const DEV_HUB_SCRATCH_ORGS: ScratchOrgs = { create: createScratchOrg, remove: removeScratchOrg };

/** The form of a code of a failed signup, such as `C-1016`. */
const SIGNUP_CODE = '([A-Z]{1,2}-\\d{4})';
/** The message the library gives a failed signup whose code it does not know, whole (`SignupFailedError`). */
const UNKNOWN_SIGNUP = new RegExp(`^The request to create a scratch org failed with error code: ${SIGNUP_CODE}\\.$`);

/**
 * The code of a failed signup where the library names one in what it advises, or in the one message it gives a code it
 * does not know. Nothing else of it.
 */
export function signupCode(error: unknown): string | null {
  const actions = (error as { actions?: unknown } | null)?.actions;
  if (Array.isArray(actions)) {
    for (const action of actions) {
      const code =
        typeof action === 'string'
          ? new RegExp(`\\berror code ${SIGNUP_CODE}\\.?$`).exec(action.trim())?.[1]
          : undefined;
      if (code !== undefined) return code;
    }
  }
  const message = error instanceof Error ? error.message : undefined;
  return (message === undefined ? undefined : UNKNOWN_SIGNUP.exec(message)?.[1]) ?? null;
}

export const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);

/** What a step works with once its scratch org is created and logged in to. */
export interface OnScratchOrg {
  /** The login of the scratch org. */
  readonly scratch: OrgSession;
  /** The user of the org, of whom the library saved a login in the home folder of the step. */
  readonly username: string;
  /** The variables of the process without those of OrgLens, so that the engine logs in with the login the library saved. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** A folder of the step's own, which goes when the step ends. */
  readonly work: string;
  /** `After <seconds> s`, counted from the start of the step. */
  readonly after: () => string;
  /** Hands over work that was not waited for, which the end of the step waits for a little before its folder goes. */
  readonly abandon: (work: Promise<unknown>) => void;
}

/** How a step reaches the Dev Hub. A test hands in its own. */
export interface ScratchOrgOptions {
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  /** The folder the home folder and the folder of the step are made in. Default: the one of the system. */
  readonly tmp?: string | undefined;
  readonly scratchOrgs?: ScratchOrgs | undefined;
}

/**
 * Creates a scratch org from the Dev Hub with the definition, hands it to `work`, and deletes it, also after a
 * failure. `notDone` begins each failure before the org is there: `the codebase apex-recipes was not deployed`.
 */
export async function onScratchOrg(
  log: PublicLog,
  notDone: string,
  definition: Json,
  apiVersion: string | null,
  options: ScratchOrgOptions,
  work: (org: OnScratchOrg) => Promise<void>,
): Promise<void> {
  const env = loginEnvironment(log, options.env, 'dev-hub');
  if (env === undefined) return;
  const scratchOrgs = options.scratchOrgs ?? DEV_HUB_SCRATCH_ORGS;

  // The library keeps its logins in the home folder: of the Dev Hub, with its session, and of the scratch org. This one
  // is the step's own and goes when the step ends, also where the process exits on the way. A signal that stops the
  // process leaves it in the temporary folder of the runner. The engine looks for logins there too.
  const own = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-scratch-'));
  const home = join(own, 'home');
  const folder = join(own, 'work');
  // A home folder that holds no login, for the login to the Dev Hub before the delete (`freshHub`).
  const later = join(own, 'later');
  for (const dir of [home, folder, later]) mkdirSync(dir);
  const remove = (): void => {
    try {
      rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    } catch {
      // What is left is in the temporary folder of the system.
    }
  };
  process.once('exit', remove);
  const homeBefore = { HOME: process.env['HOME'], USERPROFILE: process.env['USERPROFILE'] };
  process.env['HOME'] = home;
  process.env['USERPROFILE'] = home;
  // Without a keychain of the system, the library keeps its key in a file of that folder.
  const keychainBefore = process.env['SF_USE_GENERIC_UNIX_KEYCHAIN'];
  process.env['SF_USE_GENERIC_UNIX_KEYCHAIN'] = 'true';
  // What the engine is told: nothing of OrgLens, so that it logs in with the login the library saved.
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([variable]) => !/^ORGLENS_/i.test(variable)));

  // Work that was not waited for, which the end of the step waits for a little.
  let abandoned: Promise<unknown> = Promise.resolve();
  const started = Date.now();
  const after = (): string => `After ${seconds(Date.now() - started)} s`;
  try {
    let hub: OrgSession;
    try {
      hub = await connectToOrg(DEV_HUB, undefined, env);
    } catch (error) {
      log.fail(failureLines(log, `${notDone}, because the login to the Dev Hub failed`, error));
      return;
    }
    log.forbid(hub.instanceUrl, hub.orgId, hub.orgId.slice(0, 15), hub.username);
    log.say(`${after()}: logged in to the Dev Hub, with API version ${log.version(hub.apiVersion) ?? 'unknown'}.`);

    // The first user the library names is the one the org is deleted by. Each one is never printed.
    let user: string | undefined;
    const signedUp = (username: string): void => {
      log.forbid(username);
      user ??= username;
    };
    let created = false;
    const stages = new Set<string>();
    const stage = (name: string): void => {
      if (!STAGES.has(name) || stages.has(name)) return;
      stages.add(name);
      log.say(`${after()}: the library reports the stage "${name}" of the creation of the scratch org.`);
    };
    try {
      let username: string;
      try {
        username = await scratchOrgs.create(hub, definition, apiVersion, signedUp, stage);
      } catch (error) {
        const code = signupCode(error);
        log.fail([
          ...failureLines(log, `${notDone}, because the scratch org was not created`, error),
          ...(code === null ? [] : [`Code of the signup: ${code}`]),
        ]);
        return;
      }
      signedUp(username);
      created = true;
      let scratch: OrgSession;
      try {
        scratch = await connectToOrg(SCRATCH, username, plainEnv);
      } catch (error) {
        log.fail(failureLines(log, `${notDone}, because the login to the scratch org failed`, error));
        return;
      }
      log.forbid(scratch.instanceUrl, scratch.orgId, scratch.orgId.slice(0, 15), scratch.username);
      log.say(
        `${after()}: the scratch org is created and logged in to, with API version ${log.version(scratch.apiVersion) ?? 'unknown'}.`,
      );
      await work({
        scratch,
        username,
        env: plainEnv,
        work: folder,
        after,
        abandon: (left) => {
          abandoned = left;
        },
      });
    } finally {
      if (user === undefined) {
        log.say(
          `The Dev Hub named no user of a scratch org, so nothing was deleted. An org it creates all the same ends after ${plural(DURATION_DAYS, 'day', 'days')}.`,
        );
      } else {
        try {
          const removed = await scratchOrgs.remove(await freshHub(log, hub, env, later), user);
          log.say(
            removed === 'deleted'
              ? `${after()}: the scratch org is deleted.`
              : `${after()}: the Dev Hub holds no active scratch org of the user it named, so nothing was deleted.` +
                  (created
                    ? ''
                    : ` An org that becomes active after all ends after ${plural(DURATION_DAYS, 'day', 'days')}.`),
          );
        } catch (error) {
          log.fail([
            ...failureLines(log, 'The scratch org was not deleted', error),
            `It ends after ${plural(DURATION_DAYS, 'day', 'days')}. Until then it counts against the scratch orgs the Dev Hub may hold.`,
          ]);
        }
      }
    }
  } finally {
    for (const [variable, value] of Object.entries({ ...homeBefore, SF_USE_GENERIC_UNIX_KEYCHAIN: keychainBefore })) {
      if (value === undefined) Reflect.deleteProperty(process.env, variable);
      else process.env[variable] = value;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      abandoned,
      new Promise((resolve) => {
        timer = setTimeout(resolve, ABANDONED_MS);
      }),
    ]);
    clearTimeout(timer);
    process.off('exit', remove);
    remove();
  }
}

/**
 * The Dev Hub for the delete: a new login with its key, since the session of the first can have expired while the
 * step worked, or that session where the new login fails. The new login is made from a home folder that holds no login,
 * as the library saved one of the Dev Hub in the home folder of the step, and a login with the key refuses a user who
 * has one there.
 *
 * The files that the library writes where a home folder lacks them, its key and its list of aliases, are copied there.
 * Work that was not waited for uses the same home folder from here on. Where it logs in at the same time, both would
 * write those files at once, and one could read a file that the other has only opened: "Unexpected end of JSON input".
 */
async function freshHub(
  log: PublicLog,
  hub: OrgSession,
  env: Readonly<Record<string, string | undefined>>,
  home: string,
): Promise<OrgSession> {
  const before = { HOME: process.env['HOME'], USERPROFILE: process.env['USERPROFILE'] };
  const kept = join(homedir(), '.sfdx');
  process.env['HOME'] = home;
  process.env['USERPROFILE'] = home;
  try {
    for (const file of ['key.json', 'alias.json']) {
      if (existsSync(join(kept, file))) cpSync(join(kept, file), join(home, '.sfdx', file));
    }
    const fresh = await connectToOrg(DEV_HUB, undefined, env);
    log.forbid(fresh.instanceUrl, fresh.orgId, fresh.orgId.slice(0, 15), fresh.username);
    return fresh;
  } catch (error) {
    for (const line of failureLines(
      log,
      'The second login to the Dev Hub, for the delete, failed, so the first is used',
      error,
    ))
      log.say(line);
    return hub;
  } finally {
    for (const [variable, value] of Object.entries(before)) {
      if (value === undefined) Reflect.deleteProperty(process.env, variable);
      else process.env[variable] = value;
    }
  }
}

/** The log, as long as the step listens: work that was not waited for says nothing after that. */
export function until(log: PublicLog, listening: () => boolean): PublicLog {
  return Object.assign(Object.create(log) as PublicLog, {
    say: (line: string): void => {
      if (listening()) log.say(line);
    },
    fail: (lines: readonly string[]): void => {
      if (listening()) log.fail(lines);
    },
  });
}
