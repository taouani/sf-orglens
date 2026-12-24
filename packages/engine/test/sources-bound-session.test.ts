/**
 * A login of the Salesforce CLI that is bound to a private key (decision record 0241), against a mock org on this
 * machine. The org accepts such a session only with a proof, signed with the key, for each request.
 */
import { readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrgSource } from '../src/core/config/config.ts';
import { readDependencies } from '../src/sources/dependency-api.ts';
import { describeObjects, listObjects } from '../src/sources/describe.ts';
import { metadataApi } from '../src/sources/metadata-api.ts';
import { MetadataRequestError } from '../src/sources/org-http.ts';
import { connectToOrg, type OrgSession } from '../src/sources/org.ts';
import { makeLoginKey } from './helpers/bound-login.ts';
import { forgetCliLogins, homeFiles, seedCliLogin } from './helpers/cli-logins.ts';
import { dependencyRow, mockDependencies } from './helpers/mock-dependencies.ts';
import { metadataFromSource, soapFault } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockAnswer, type MockOrg } from './helpers/mock-org.ts';

const ORG_ID = '00Dxx0000000001EAA';
const source: OrgSource = {
  name: 'prod',
  kind: 'org',
  description: null,
  orgId: ORG_ID,
  loginUrl: null,
  excludeTypes: [],
};
const LOGIN = { username: 'zoe@example.com', orgId: ORG_ID };
const FAST = { requestMs: 5_000, repeats: 0, repeatAfterMs: 10 };

let mock: MockOrg;
let key: Awaited<ReturnType<typeof makeLoginKey>>;

/** Logs in with a session that is bound to the key. */
async function login(
  accessToken = 'bound-session',
  refreshToken?: string,
  keyName: string | null = key.name,
): Promise<OrgSession> {
  await seedCliLogin({
    ...LOGIN,
    instanceUrl: mock.url,
    accessToken,
    ...(refreshToken === undefined ? {} : { refreshToken }),
    key: keyName,
  });
  return connectToOrg(source, undefined, {});
}

/** Logs in with a session that is not bound to a key. */
async function plainLogin(refreshToken?: string): Promise<OrgSession> {
  mock.sessions.add('plain-session');
  await seedCliLogin({
    ...LOGIN,
    instanceUrl: mock.url,
    accessToken: 'plain-session',
    ...(refreshToken === undefined ? {} : { refreshToken }),
  });
  return connectToOrg(source, undefined, {});
}

/** Lets the org renew the session of the login, for who holds its key. */
function renewable(): void {
  mock.refreshTokens.add('valid-refresh');
  mock.bound.set('valid-refresh', key.thumbprint);
}

/** A refusal of the REST API that asks for a text in the proof. */
const refusal = (status: number, headers: Readonly<Record<string, string>>): MockAnswer => ({
  status,
  body: '[{"message":"use_dpop_nonce","errorCode":"INVALID_DPOP_PROOF"}]',
  headers,
});

/** Asks each API of the org that OrgLens asks, once with each kind of request. */
async function askEverything(session: OrgSession): Promise<void> {
  const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
  try {
    expect((await metadata.describe()).length).toBeGreaterThan(20);
    expect((await metadata.list('ApexClass')).length).toBeGreaterThan(5);
  } finally {
    await metadata.close();
  }
  expect(await readDependencies(session, { limits: FAST })).toMatchObject({ state: 'whole' });
  expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'whole', code: null });
  expect(await describeObjects(session, ['Invoice__c'], { limits: FAST })).toMatchObject({ state: 'whole' });
}

/** The requests so far, without those for the list of versions, which need no session. */
const asked = (): MockOrg['requests'] => mock.requests.filter(({ path }) => path !== '/services/data');

beforeAll(async () => {
  mock = await startMockOrg({ versions: ['65.0', '66.0'] });
  mock.metadata = await metadataFromSource(join(import.meta.dirname, '../../../fixtures/billing-sfdx/force-app'));
  mock.dependencies = mockDependencies([
    dependencyRow(mock.metadata, ['ApexClass', 'InvoiceService'], ['CustomField', 'Invoice__c.Status__c']),
  ]);
});
beforeEach(async () => {
  key = await makeLoginKey();
  mock.sessions.add('bound-session');
  mock.bound.set('bound-session', key.thumbprint);
});
afterEach(async () => {
  key.undo();
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.refreshTokens.clear();
  mock.bound.clear();
  mock.nonce = null;
  mock.intercept = null;
  await forgetCliLogins();
});
afterAll(async () => {
  await mock.close();
});

describe('a session that is bound to a key', () => {
  it('is used for every API, with a proof of its own for each request', async () => {
    await askEverything(await login());
    const requests = asked();
    expect(new Set(requests.map(({ path }) => path.replace(/^\/services\/(\w+)\/.*$/, '$1')))).toEqual(
      new Set(['data', 'Soap']),
    );
    // The mock org takes a proof only for its request, and once.
    expect(requests.map(({ proof }) => proof)).not.toContain(null);
    expect(new Set(requests.map(({ proof }) => proof)).size).toBe(requests.length);
    for (const { path, scheme, session, body } of requests) {
      if (!path.startsWith('/services/Soap/')) expect([scheme, session]).toEqual(['DPoP', 'bound-session']);
      else {
        // The Metadata API reads the session and the proof from the message.
        expect([scheme, session]).toEqual([null, null]);
        expect(body).toMatch(
          /<SessionHeader><sessionId>bound-session<\/sessionId><\/SessionHeader><DpopProofHeader><proof>[^<]+<\/proof><\/DpopProofHeader>/,
        );
      }
    }
  });

  it('sends a request once more where the org wants a text of its own in the proof', async () => {
    const session = await login();
    for (const ask of [
      async () => {
        expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'whole', requests: 1 });
      },
      async () => {
        const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
        expect((await metadata.list('ApexClass')).length).toBeGreaterThan(5);
        await metadata.close();
      },
    ]) {
      mock.nonce = `text-${String(mock.requests.length)}`;
      mock.requests.length = 0;
      await ask();
      // The first request learns the text. The next ones hold it from the start.
      expect(mock.requests).toHaveLength(2);
      await ask();
      expect(mock.requests).toHaveLength(3);
    }
  });

  it('takes over the text of an answer that is no refusal, also of a request that was sent once more', async () => {
    const session = await login();
    const listed = { status: 200, body: '{"sobjects":[]}', headers: { 'DPoP-Nonce': 'the-next' } };
    for (const answers of [[listed], [refusal(400, { 'DPoP-Nonce': 'the-first' }), listed]]) {
      mock.nonce = null;
      mock.intercept = () => answers.shift();
      await listObjects(session, { limits: FAST });
      expect(answers).toEqual([]);
      mock.intercept = null;
      mock.nonce = 'the-next';
      mock.requests.length = 0;
      expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'whole' });
      expect(mock.requests).toHaveLength(1);
    }
  });

  it('sends a request again within the time limit of the first', async () => {
    const session = await login();
    const limits = vi.spyOn(AbortSignal, 'timeout');
    mock.nonce = 'a-text';
    mock.requests.length = 0;
    await listObjects(session, { limits: FAST });
    expect(mock.requests).toHaveLength(2);
    expect(limits.mock.calls).toEqual([[FAST.requestMs]]);
    limits.mockRestore();
  });

  it('reads what the org wants in a header of the refusal alone, and in a refusal only', async () => {
    const session = await login();
    const asks = { 'WWW-Authenticate': 'DPoP error="use_dpop_nonce"' };
    for (const [answer, requests] of [
      [{ ...refusal(401, { ...asks, 'DPoP-Nonce': 'text-1' }), body: '[{"message":"no","errorCode":"NO"}]' }, 2],
      // An answer that is no refusal, or that brings no text, is the answer.
      [{ status: 200, body: '{"sobjects":[],"said":"use_dpop_nonce"}', headers: { 'DPoP-Nonce': 'text-2' } }, 1],
      [refusal(400, { ...asks, 'DPoP-Nonce': '' }), 1],
      [refusal(400, asks), 1],
    ] as const) {
      mock.requests.length = 0;
      mock.intercept = () => {
        mock.intercept = null;
        return answer;
      };
      await listObjects(session, { limits: FAST });
      expect(mock.requests).toHaveLength(requests);
    }
  });

  it('is sent with the headers that a session that is not bound is sent with', async () => {
    const sent = async (session: OrgSession): Promise<unknown[]> => {
      mock.requests.length = 0;
      await askEverything(session);
      return asked().map(({ method, path, query, headers }) => {
        // The length of a message to the Metadata API is that of the message with the proof.
        const others = Object.entries(headers).filter(([name]) => !['authorization', 'dpop'].includes(name));
        const alike = others.map(([name, value]) => [name, name === 'content-length' ? 'a length' : value] as const);
        return [method, path, String(query), new Map(alike)];
      });
    };
    const bound = await sent(await login());
    await forgetCliLogins();
    expect(await sent(await plainLogin())).toEqual(bound);
    expect(bound.length).toBeGreaterThan(5);
  });

  it('gives up where the org goes on asking for another text', async () => {
    const session = await login();
    mock.requests.length = 0;
    mock.intercept = () => refusal(400, { 'DPoP-Nonce': `text-${String(mock.requests.length)}` });
    expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'none', code: 'INVALID_DPOP_PROOF' });
    expect(mock.requests).toHaveLength(2);
  });

  it('gives up where the org refuses each renewed session', async () => {
    renewable();
    const session = await login('bound-session', 'valid-refresh');
    mock.requests.length = 0;
    mock.intercept = ({ path }) =>
      path.endsWith('/sobjects') ? refusal(401, { 'DPoP-Nonce': `text-${String(mock.requests.length)}` }) : undefined;
    expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'none' });
    // Twice for each session: the first one, and two that the client renewed.
    expect(mock.requests.filter(({ path }) => path.endsWith('/sobjects'))).toHaveLength(6);
  });

  it.each(['bound', 'plain'])(
    'gives up the login where the org refuses each renewed session: a %s one',
    async (kind) => {
      mock.refreshTokens.add('valid-refresh');
      if (kind === 'bound') renewable();
      mock.intercept = ({ path }) =>
        path === '/services/data/v66.0/'
          ? refusal(401, { 'DPoP-Nonce': `text-${String(mock.requests.length)}` })
          : undefined;
      const attempt = kind === 'bound' ? login('bound-session', 'valid-refresh') : plainLogin('valid-refresh');
      await expect(attempt).rejects.toMatchObject({
        code: 'LOGIN_FAILED',
        details: { reason: 'SESSION_EXPIRED', source: 'prod' },
      });
      // The library sends a request with a proof again itself where the org asks for a text.
      const sent = mock.requests.filter(({ path }) => path === '/services/data/v66.0/');
      expect(sent).toHaveLength(kind === 'bound' ? 6 : 3);
    },
  );

  it('gives up a session that is not bound to a key as well', async () => {
    mock.refreshTokens.add('valid-refresh');
    const session = await plainLogin('valid-refresh');
    mock.requests.length = 0;
    mock.intercept = ({ path }) => (path.endsWith('/sobjects') ? refusal(401, {}) : undefined);
    expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'none', code: 'INVALID_SESSION_ID' });
    expect(mock.requests.filter(({ path }) => path.endsWith('/sobjects'))).toHaveLength(3);
  });

  it('waits for the proof of the new session where another request renews it', async () => {
    renewable();
    const session = await login('bound-session', 'valid-refresh');
    const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
    const renewing = Promise.withResolvers<undefined>();
    const refused = new Set<string>();
    mock.intercept = async ({ path, body }) => {
      // The library asks the org about the org before the connection has the new session.
      if (path.endsWith('/query')) {
        renewing.resolve(undefined);
        await new Promise((resolve) => setTimeout(resolve, 250));
        return undefined;
      }
      const type = /<type>(Apex\w+)<\/type>/.exec(body)?.[1];
      if (type === undefined || refused.has(type)) return undefined;
      refused.add(type);
      if (type === 'ApexTrigger') return soapFault('INVALID_SESSION_ID', 'Invalid Session ID');
      await renewing.promise;
      return { ...soapFault('INVALID_DPOP_PROOF', 'use_dpop_nonce'), headers: { 'DPoP-Nonce': 'a-text' } };
    };
    mock.requests.length = 0;
    const [classes, triggers] = await Promise.all([metadata.list('ApexClass'), metadata.list('ApexTrigger')]);
    await metadata.close();
    expect([classes.length > 5, triggers.length > 0]).toEqual([true, true]);
    const messages = mock.requests.filter(({ path }) => path.startsWith('/services/Soap/')).map(({ body }) => body);
    expect(messages).toHaveLength(4);
    expect(messages.filter((body) => !body.includes('<DpopProofHeader>'))).toEqual([]);
    expect(messages.map((body) => /<sessionId>([^<]*)</.exec(body)?.[1] === 'bound-session')).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('gives up where the Metadata API refuses each renewed session', async () => {
    renewable();
    const session = await login('bound-session', 'valid-refresh');
    const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
    mock.requests.length = 0;
    mock.intercept = ({ path }) =>
      path.startsWith('/services/Soap/') ? soapFault('INVALID_SESSION_ID', 'Invalid Session ID') : undefined;
    await expect(metadata.list('ApexClass')).rejects.toMatchObject({ kind: 'session' });
    await metadata.close();
    // The first session, and two that the client renewed.
    expect(mock.requests.filter(({ path }) => path.startsWith('/services/Soap/'))).toHaveLength(3);
  });

  it('gives up where the Salesforce CLI logged in again with another key', async () => {
    renewable();
    const session = await login('bound-session', 'valid-refresh');
    const other = await makeLoginKey();
    try {
      mock.bound.set('valid-refresh', other.thumbprint);
      await seedCliLogin({
        ...LOGIN,
        instanceUrl: mock.url,
        accessToken: 'next',
        refreshToken: 'valid-refresh',
        key: other.name,
      });
      mock.sessions.clear();
      expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'none' });
      const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
      await expect(metadata.list('ApexClass')).rejects.toBeInstanceOf(MetadataRequestError);
      await metadata.close();
    } finally {
      other.undo();
    }
  });

  it('does not send a request again for another refusal that brings a text', async () => {
    const session = await login();
    mock.requests.length = 0;
    mock.intercept = () => ({
      status: 400,
      body: '[{"message":"no","errorCode":"INVALID_TYPE"}]',
      headers: { 'DPoP-Nonce': 'text' },
    });
    expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'none', code: 'INVALID_TYPE' });
    expect(mock.requests).toHaveLength(1);
  });

  it('is written into a message that is older than the session', async () => {
    renewable();
    const session = await login('bound-session', 'valid-refresh');
    const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
    // The org asks for a text, and another request renews the session before the message goes out again.
    mock.intercept = async () => {
      mock.intercept = null;
      mock.sessions.clear();
      expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'whole' });
      return { ...soapFault('INVALID_DPOP_PROOF', 'use_dpop_nonce'), headers: { 'DPoP-Nonce': 'a-text' } };
    };
    mock.requests.length = 0;
    expect((await metadata.list('ApexClass')).length).toBeGreaterThan(5);
    await metadata.close();
    const messages = mock.requests.filter(({ path }) => path.startsWith('/services/Soap/')).map(({ body }) => body);
    expect(messages.map((body) => /<sessionId>([^<]*)</.exec(body)?.[1])).toEqual([
      'bound-session',
      session.connection.accessToken,
    ]);
  });

  it('is written into a message as XML writes a text', async () => {
    mock.sessions.add('bound<&>session');
    mock.bound.set('bound<&>session', key.thumbprint);
    const session = await login('bound<&>session');
    const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
    mock.requests.length = 0;
    await expect(metadata.list('ApexClass')).rejects.toBeInstanceOf(MetadataRequestError);
    await metadata.close();
    expect(mock.requests[0]?.body).toContain('<sessionId>bound&#60;&#38;&#62;session</sessionId>');
  });

  it('is renewed as a session bound to the same key', async () => {
    renewable();
    const session = await login('expired-session', 'valid-refresh');
    expect(session.connection.accessToken).toMatch(/^session-\d+$/);
    expect(mock.bound.get(session.connection.accessToken ?? '')).toBe(key.thumbprint);
    await askEverything(session);
    // It can expire while OrgLens reads, too: then the library renews it, and the request goes out with the new one.
    for (const ask of [
      async () => {
        expect(await listObjects(session, { limits: FAST })).toMatchObject({ state: 'whole' });
      },
      async () => {
        const metadata = await metadataApi(session.connection, session.apiVersion, { ...FAST, zipMs: 5_000 });
        expect((await metadata.list('ApexClass')).length).toBeGreaterThan(5);
        await metadata.close();
      },
    ]) {
      const before = session.connection.accessToken;
      mock.sessions.clear();
      await ask();
      expect(session.connection.accessToken).not.toBe(before);
    }
  });

  it('writes nothing into the home folder while the session is valid', async () => {
    mock.nonce = 'a-text';
    const first = await login();
    const contents = (): [string, string][] =>
      homeFiles().map((file) => [file, readFileSync(join(homedir(), file), 'utf8')]);
    const before = contents();
    expect(before.map(([file]) => file)).toContain(`.sfdx/dpop/${key.name}.key`);
    await askEverything(first);
    await askEverything(await connectToOrg(source, undefined, {}));
    expect(contents()).toEqual(before);
  });

  it.each([
    [
      'its key is gone',
      () => {
        rmSync(join(homedir(), '.sfdx', 'dpop', `${key.name}.key`));
        return login();
      },
    ],
    ['it names no key', () => login('bound-session', undefined, null)],
  ])('is refused with a hint to log in again where %s', async (_, connect) => {
    const error = await connect().catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ code: 'LOGIN_FAILED', details: { reason: 'SESSION_EXPIRED', source: 'prod' } });
    expect((error as { hint: string }).hint).toContain('sf org login web');
    expect((error as Error).message).toBe(
      'The login "zoe@example.com" of the Salesforce CLI is bound to a key that could not be read on this machine.',
    );
  });
});

describe('a session that is not bound to a key', () => {
  it('is sent without a proof', async () => {
    await askEverything(await plainLogin());
    expect(new Set(asked().map(({ proof }) => proof))).toEqual(new Set([null]));
    expect(new Set(asked().map(({ scheme }) => scheme))).toEqual(new Set(['Bearer', null]));
  });
});
