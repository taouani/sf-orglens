/**
 * A stand-in for a Salesforce org: a small HTTP server on this machine that
 * answers the few requests a login and an identity check make.
 *
 * It issues sessions for a login with a key (it checks the signature, the
 * audience, the app and the user, as Salesforce does) and for a refresh
 * token, lists API versions, and says who is logged in. Every request is
 * recorded, so a test can say what was asked.
 *
 * It knows no metadata until a test gives it some (`mock-metadata.ts`).
 * Then it answers the Metadata API as well, and describes the objects of
 * the metadata through the REST API. With rows of the Dependency API
 * (`mock-dependencies.ts`) it answers the queries for them.
 */
import { createVerify } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { MockDependencies } from './mock-dependencies.ts';
import { soapFault, type MockMetadata } from './mock-metadata.ts';

interface MockRequest {
  readonly method: string;
  readonly path: string;
  /** What stands after the question mark of the address. */
  readonly query: URLSearchParams;
  /** The session the request was made with, or `null`. */
  readonly session: string | null;
  readonly form: URLSearchParams;
  /** The body as it was sent. */
  readonly body: string;
}

interface MockAnswer {
  readonly status: number;
  readonly body: string;
  readonly type?: string;
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * What happens after the first half of the body is sent. `cut`: the connection is closed. `stall`: nothing more
   * is sent, and the answer never ends.
   */
  readonly halfway?: 'cut' | 'stall';
}

export interface MockOrg {
  /** Scheme, host and port. */
  readonly url: string;
  /** The id of the org, with 18 characters. */
  readonly orgId: string;
  /** The API versions the org says it has. A test changes them to make the org one release newer. */
  readonly versions: string[];
  readonly requests: MockRequest[];
  /** The sessions the org accepts. A test adds the session of a login it has seeded, and removes one to let it expire. */
  readonly sessions: Set<string>;
  /** The refresh tokens the org accepts. */
  readonly refreshTokens: Set<string>;
  /** The login with a key the org accepts. `null`: none. */
  key: {
    readonly username: string;
    readonly clientId: string;
    readonly publicKey: string;
    /** The audiences the org accepts. Default: its own address. */
    readonly audiences?: readonly string[];
  } | null;
  /** The metadata the org holds. `null`: it does not answer the Metadata API. */
  metadata: MockMetadata | null;
  /** The rows of the Dependency API the org holds. `null`: it does not have the API, and says so. */
  dependencies: MockDependencies | null;
  /** While this is true, the org takes every request and answers none. */
  stall: boolean;
  /** Set by a test to answer a request in another way. Returning `undefined` leaves the request to the org. */
  intercept: ((request: MockRequest) => MockAnswer | Promise<MockAnswer | undefined> | undefined) | null;
  /** The requests so far as `METHOD path`, without the ones for the list of versions. */
  asked(): string[];
  close(): Promise<void>;
}

const json = (value: unknown, status = 200): MockAnswer => ({ status, body: JSON.stringify(value) });
const refused = (description: string): MockAnswer =>
  json({ error: 'invalid_grant', error_description: description }, 400);

export async function startMockOrg(options: { orgId?: string; versions?: readonly string[] } = {}): Promise<MockOrg> {
  const orgId = options.orgId ?? '00Dxx0000000001EAA';
  const userId = '005xx000000001AAAA';
  const versions = [...(options.versions ?? ['65.0', '66.0', '9.0'])];
  let issued = 0;
  let url = '';

  const session = (scope: string): MockAnswer => {
    issued += 1;
    const accessToken = `session-${String(issued)}`;
    org.sessions.add(accessToken);
    return json({
      access_token: accessToken,
      instance_url: url,
      id: `${url}/id/${orgId}/${userId}`,
      token_type: 'Bearer',
      scope,
    });
  };

  const token = (form: URLSearchParams): MockAnswer => {
    if (form.get('grant_type') === 'refresh_token') {
      return org.refreshTokens.has(form.get('refresh_token') ?? '')
        ? session('api refresh_token')
        : refused('expired access/refresh token');
    }
    if (form.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer') {
      return json({ error: 'unsupported_grant_type', error_description: 'grant type not supported' }, 400);
    }
    const [head = '', claims = '', signature = ''] = (form.get('assertion') ?? '').split('.');
    const { key } = org;
    if (key === null) return json({ error: 'invalid_client_id', error_description: 'client identifier invalid' }, 400);
    let said: { iss?: unknown; sub?: unknown; aud?: unknown; exp?: unknown };
    try {
      said = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8')) as typeof said;
    } catch {
      return refused('invalid assertion');
    }
    if (said.iss !== key.clientId) {
      return json({ error: 'invalid_client_id', error_description: 'client identifier invalid' }, 400);
    }
    if (!createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(key.publicKey, signature, 'base64url')) {
      return refused('invalid assertion');
    }
    if (!(key.audiences ?? [url]).includes(String(said.aud))) return refused('audience is invalid');
    if (typeof said.exp !== 'number' || said.exp * 1000 <= Date.now()) return refused('expired authorization code');
    if (said.sub !== key.username) return refused("user hasn't approved this consumer");
    return session('api');
  };

  const answer = async (request: MockRequest): Promise<MockAnswer> => {
    const intercepted = await org.intercept?.(request);
    if (intercepted !== undefined) return intercepted;
    if (request.path.startsWith('/services/Soap/m/') && request.method === 'POST' && org.metadata !== null) {
      // A request to the Metadata API carries the session in its body.
      const session = /<sessionId>([^<]*)<\/sessionId>/.exec(request.body)?.[1] ?? '';
      if (!org.sessions.has(session))
        return soapFault('INVALID_SESSION_ID', 'Invalid Session ID found in SessionHeader');
      return org.metadata.answer(request.body);
    }
    if (request.path === '/services/oauth2/token' && request.method === 'POST') return token(request.form);
    if (request.path === '/services/data' || request.path === '/services/data/') {
      return json(
        versions.map((version) => ({ label: `Release ${version}`, url: `/services/data/v${version}`, version })),
      );
    }
    if (request.session === null || !org.sessions.has(request.session)) {
      return json([{ message: 'Session expired or invalid', errorCode: 'INVALID_SESSION_ID' }], 401);
    }
    if (/^\/services\/data\/v\d+\.\d\/?$/.test(request.path)) {
      return json({ identity: `${url}/id/${orgId}/${userId}`, metadata: `${request.path}/metadata` });
    }
    if (/^\/services\/data\/v\d+\.\d\/tooling\/query\/?$/.test(request.path)) {
      if (org.dependencies === null) {
        return json(
          [{ message: "sObject type 'MetadataComponentDependency' is not supported.", errorCode: 'INVALID_TYPE' }],
          400,
        );
      }
      const { status, body } = org.dependencies.answer(request.query.get('q') ?? '', org.metadata);
      return { status, body };
    }
    const described = /^\/services\/data\/v\d+\.\d\/sobjects\/([^/]+)\/describe\/?$/.exec(request.path)?.[1];
    if (described !== undefined && request.method === 'GET') {
      const description = org.metadata?.describe(decodeURIComponent(described)) ?? null;
      if (description !== null) return json(description);
      return json([{ errorCode: 'NOT_FOUND', message: 'The requested resource does not exist' }], 404);
    }
    // After it has renewed a session, the Salesforce library itself asks the org about the org.
    if (/\/query\/?$/.test(request.path)) {
      return json({
        totalSize: 1,
        done: true,
        records: [
          {
            attributes: { type: 'Organization' },
            Name: 'Mock Org',
            InstanceName: 'MOCK',
            IsSandbox: false,
            TrialExpirationDate: null,
            NamespacePrefix: null,
            OrganizationType: 'Developer Edition',
          },
        ],
      });
    }
    return json([{ errorCode: 'NOT_FOUND', message: 'The requested resource does not exist' }], 404);
  };

  // Diagnostics of issue #175, not for merging: with ORGLENS_MOCK_TRACE set, the mock says on stderr when a request
  // waits long for its body or its answer, or when no request comes for long while the mock is open.
  const trace = process.env['ORGLENS_MOCK_TRACE'] !== undefined;
  const began = Date.now();
  const waiting = new Map<number, { at: number; what: string; told: boolean }>();
  let lastSeen = { at: Date.now(), what: 'start' };
  let idleTold = false;
  let sequence = 0;
  const say = (text: string): void => {
    process.stderr.write(`[mock-trace ${String(Date.now() - began)} ms] ${text}\n`);
  };
  const watch = trace
    ? setInterval(() => {
        const now = Date.now();
        for (const one of waiting.values()) {
          if (!one.told && now - one.at > 8_000) {
            one.told = true;
            say(`${one.what} waits since ${String(now - one.at)} ms`);
          }
        }
        if (waiting.size === 0 && !idleTold && now - lastSeen.at > 12_000) {
          idleTold = true;
          server.getConnections((_, count) => {
            say(
              `no request for ${String(now - lastSeen.at)} ms after ${lastSeen.what}, ${String(count)} connections open`,
            );
          });
        }
      }, 1_000)
    : undefined;
  watch?.unref();

  const server = createServer((incoming, outgoing) => {
    const id = (sequence += 1);
    const what = `#${String(id)} ${incoming.method ?? ''} ${(incoming.url ?? '').split('?')[0] ?? ''}`;
    if (trace) {
      const now = Date.now();
      if (idleTold) say(`${what} came after ${String(now - lastSeen.at)} ms`);
      idleTold = false;
      waiting.set(id, { at: now, what, told: false });
      lastSeen = { at: now, what: `${what} came` };
      outgoing.on('finish', () => {
        const one = waiting.get(id);
        waiting.delete(id);
        if (one?.told === true) say(`${what} answered after ${String(Date.now() - one.at)} ms`);
        lastSeen = { at: Date.now(), what: `${what} answered` };
      });
      outgoing.on('close', () => {
        if (waiting.has(id)) say(`${what} closed before its answer`);
        waiting.delete(id);
      });
    }
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      const address = new URL(incoming.url ?? '/', url);
      const sent = Buffer.concat(chunks).toString('utf8');
      const request: MockRequest = {
        method: incoming.method ?? '',
        path: address.pathname,
        query: address.searchParams,
        session: /^Bearer (.+)$/.exec(incoming.headers.authorization ?? '')?.[1] ?? null,
        form: new URLSearchParams(sent),
        body: sent,
      };
      org.requests.push(request);
      if (org.stall) return;
      void answer(request).then(
        ({ status, body, type, headers, halfway }) => {
          outgoing.writeHead(status, { 'content-type': type ?? 'application/json', ...headers });
          if (halfway === undefined) {
            outgoing.end(body);
            return;
          }
          outgoing.write(body.slice(0, Math.ceil(body.length / 2)), () => {
            if (halfway === 'cut') outgoing.destroy();
          });
        },
        (error: unknown) => {
          outgoing.writeHead(500, { 'content-type': 'text/plain' });
          outgoing.end(`The mock org failed: ${String(error)}`);
        },
      );
    });
  });

  const org: MockOrg = {
    get url() {
      return url;
    },
    orgId,
    versions,
    requests: [],
    sessions: new Set(),
    refreshTokens: new Set(),
    key: null,
    metadata: null,
    dependencies: null,
    stall: false,
    intercept: null,
    asked: () =>
      org.requests
        .filter((request) => !/^\/services\/data\/?$/.test(request.path))
        .map((request) => `${request.method} ${request.path}`),
    close: () =>
      new Promise((resolve) => {
        if (watch !== undefined) clearInterval(watch);
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return org;
}
