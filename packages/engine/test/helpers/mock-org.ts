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
 *
 * A session can be bound to a key (`bound`). Then every request needs a
 * proof signed with that key, as RFC 9449 describes it: of this method,
 * this address and this session, used once, and with the text the org
 * wants in it (`nonce`), where it wants one.
 */
import { createHash, createPublicKey, createVerify, verify, type JsonWebKey } from 'node:crypto';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import type { MockDependencies } from './mock-dependencies.ts';
import { soapFault, type MockMetadata } from './mock-metadata.ts';

interface MockRequest {
  readonly method: string;
  readonly path: string;
  /** What stands after the question mark of the address. */
  readonly query: URLSearchParams;
  /** The session the request was made with, or `null`. */
  readonly session: string | null;
  /** How the session was named in a header of the request, `Bearer` or `DPoP`, or `null`. */
  readonly scheme: string | null;
  /** The proof that came with the request, in a header or in the message to the Metadata API, or `null`. */
  readonly proof: string | null;
  /** The headers of the request, by their names in small letters. */
  readonly headers: IncomingHttpHeaders;
  readonly form: URLSearchParams;
  /** The body as it was sent. */
  readonly body: string;
}

export interface MockAnswer {
  readonly status: number;
  readonly body: string;
  readonly type?: string;
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * What happens after the first half of the body is sent. `cut`: the connection is closed. `stall`: nothing more
   * is sent, and the answer never ends.
   */
  readonly halfway?: 'cut' | 'stall';
  /** The body is sent packed with gzip, with its length after packing in `content-length`, as a server may. */
  readonly packed?: true;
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
  /** The sessions, and the tokens that renew one, that are bound to a key, each with the thumbprint of the key. */
  readonly bound: Map<string, string>;
  /** The text the org wants in the proof of a session that is bound to a key. `null`: none. */
  nonce: string | null;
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

/** The proof in the header of a request, which is named once. */
const proofIn = (header: string | string[] | undefined): string | null => (typeof header === 'string' ? header : null);

/** What a proof says, where it is well formed and signed with the key it names. */
interface Proof {
  readonly thumbprint: string;
  readonly said: Readonly<Record<string, unknown>>;
}

function readProof(proof: string): Proof | null {
  const [head = '', claims = '', signature = ''] = proof.split('.');
  try {
    const { typ, alg, jwk } = JSON.parse(Buffer.from(head, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typ !== 'dpop+jwt' || alg !== 'ES256') return null;
    const { crv, kty, x, y } = jwk as JsonWebKey;
    const key = createPublicKey({ key: { crv, kty, x, y } as JsonWebKey, format: 'jwk' });
    const signed = Buffer.from(`${head}.${claims}`);
    if (!verify('sha256', signed, { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))) return null;
    return {
      thumbprint: createHash('sha256').update(JSON.stringify({ crv, kty, x, y })).digest('base64url'),
      said: JSON.parse(Buffer.from(claims, 'base64url').toString('utf8')) as Record<string, unknown>,
    };
  } catch {
    return null;
  }
}

export async function startMockOrg(options: { orgId?: string; versions?: readonly string[] } = {}): Promise<MockOrg> {
  const orgId = options.orgId ?? '00Dxx0000000001EAA';
  const userId = '005xx000000001AAAA';
  const versions = [...(options.versions ?? ['65.0', '66.0', '9.0'])];
  let issued = 0;
  let url = '';
  /** The proofs the org took. It takes none a second time. */
  const taken = new Set<string>();

  /**
   * What is wrong with the proof of a request made with a session, or with a token that renews one, that is bound to a
   * key, or `null`. A proof names the session, but not a token that renews one.
   */
  const wrongProof = (
    request: MockRequest,
    session: string,
    renews = false,
  ): 'use_dpop_nonce' | 'invalid_dpop_proof' | null => {
    const thumbprint = org.bound.get(session);
    if (thumbprint === undefined) return null;
    const proof = request.proof === null ? null : readProof(request.proof);
    if (proof?.thumbprint !== thumbprint) return 'invalid_dpop_proof';
    const { htm, htu, ath, jti, nonce } = proof.said;
    // The library signs only for addresses of the web that are encrypted, which this org is not (`bound-login.ts`).
    const address = `${url.replace('http:', 'https:')}${request.path}`;
    const fits =
      htm === request.method &&
      htu === address &&
      ath === (renews ? undefined : createHash('sha256').update(session).digest('base64url')) &&
      typeof jti === 'string' &&
      !taken.has(jti);
    if (!fits) return 'invalid_dpop_proof';
    if (org.nonce !== null && nonce !== org.nonce) return 'use_dpop_nonce';
    taken.add(jti);
    return null;
  };
  const withNonce = (answer: MockAnswer, wrong: string): MockAnswer => ({
    ...answer,
    headers: {
      'WWW-Authenticate': `DPoP error="${wrong}"`,
      ...(org.nonce === null ? {} : { 'DPoP-Nonce': org.nonce }),
    },
  });

  const session = (scope: string, boundTo: string | null): MockAnswer => {
    issued += 1;
    const accessToken = `session-${String(issued)}`;
    org.sessions.add(accessToken);
    if (boundTo !== null) org.bound.set(accessToken, boundTo);
    return json({
      access_token: accessToken,
      instance_url: url,
      id: `${url}/id/${orgId}/${userId}`,
      token_type: boundTo === null ? 'Bearer' : 'DPoP',
      scope,
    });
  };

  const token = (request: MockRequest): MockAnswer => {
    const { form } = request;
    if (form.get('grant_type') === 'refresh_token') {
      const renewing = form.get('refresh_token') ?? '';
      if (!org.refreshTokens.has(renewing)) return refused('expired access/refresh token');
      const wrong = wrongProof(request, renewing, true);
      if (wrong !== null) return withNonce(json({ error: wrong, error_description: 'invalid proof' }, 400), wrong);
      return session('api refresh_token', org.bound.get(renewing) ?? null);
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
    return session('api', null);
  };

  const answer = async (request: MockRequest): Promise<MockAnswer> => {
    const intercepted = await org.intercept?.(request);
    if (intercepted !== undefined) return intercepted;
    if (request.path.startsWith('/services/Soap/m/') && request.method === 'POST' && org.metadata !== null) {
      // A request to the Metadata API carries the session in its body.
      const session = /<sessionId>([^<]*)<\/sessionId>/.exec(request.body)?.[1] ?? '';
      if (!org.sessions.has(session))
        return soapFault('INVALID_SESSION_ID', 'Invalid Session ID found in SessionHeader');
      const wrong = wrongProof(request, session);
      if (wrong !== null) return withNonce(soapFault('INVALID_DPOP_PROOF', wrong), wrong);
      return org.metadata.answer(request.body);
    }
    if (request.path === '/services/oauth2/token' && request.method === 'POST') return token(request);
    if (request.path === '/services/data' || request.path === '/services/data/') {
      return json(
        versions.map((version) => ({ label: `Release ${version}`, url: `/services/data/v${version}`, version })),
      );
    }
    if (request.session === null || !org.sessions.has(request.session)) {
      return json([{ message: 'Session expired or invalid', errorCode: 'INVALID_SESSION_ID' }], 401);
    }
    const wrong = wrongProof(request, request.session);
    if (wrong !== null || (org.bound.has(request.session) && request.scheme !== 'DPoP')) {
      return withNonce(json([{ message: wrong, errorCode: 'INVALID_DPOP_PROOF' }], 401), wrong ?? 'invalid_token');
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
    // The list of the objects of the org (decision record 0168).
    if (/^\/services\/data\/v\d+\.\d\/sobjects\/?$/.test(request.path) && request.method === 'GET') {
      if (org.metadata !== null) return json(org.metadata.objectList());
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

  const server = createServer((incoming, outgoing) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      const address = new URL(incoming.url ?? '/', url);
      const sent = Buffer.concat(chunks).toString('utf8');
      const request: MockRequest = {
        method: incoming.method ?? '',
        path: address.pathname,
        query: address.searchParams,
        session: /^(?:Bearer|DPoP) (.+)$/.exec(incoming.headers.authorization ?? '')?.[1] ?? null,
        scheme: /^(\w+) /.exec(incoming.headers.authorization ?? '')?.[1] ?? null,
        proof: proofIn(incoming.headers['dpop']) ?? /<proof>([^<]*)<\/proof>/.exec(sent)?.[1] ?? null,
        headers: incoming.headers,
        form: new URLSearchParams(sent),
        body: sent,
      };
      org.requests.push(request);
      if (org.stall) return;
      void answer(request).then(
        ({ status, body, type, headers, halfway, packed }) => {
          if (packed === true) {
            const bytes = gzipSync(body);
            outgoing.writeHead(status, {
              'content-type': type ?? 'application/json',
              'content-encoding': 'gzip',
              'content-length': String(bytes.length),
              ...headers,
            });
            outgoing.end(bytes);
            return;
          }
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
    bound: new Map(),
    nonce: null,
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
