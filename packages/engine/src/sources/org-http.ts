/**
 * How a request to an API of an org is sent, and how its failure is named.
 *
 * Every request has a time limit for the whole answer and follows no
 * redirect. The session is sent to the address that issued it and to no
 * other: an answer that points elsewhere is a failure, not a place to go.
 * A request is sent with the HTTP client directly, not the way the client
 * of the Salesforce library would send it: that way limits only the time
 * until an answer starts, follows redirects, and lets a connection that
 * breaks in the middle of an answer end the process.
 *
 * A login of the Salesforce CLI can be bound to a private key. The org then accepts the session only beside a proof,
 * signed with that key for this one request. The library adds the proof to the requests it sends itself, so it is
 * added here to the others (`withProof`).
 *
 * The Metadata API (`metadata-api.ts`), the Dependency API
 * (`dependency-api.ts`) and the descriptions of objects of the REST API
 * (`describe.ts`), with the list of the objects of an org, are asked through this.
 */
import { constants } from 'node:buffer';
import { PassThrough } from 'node:stream';
import type { Connection } from '@salesforce/core';
import { loadUndici } from './library.ts';
import { isFailedRenewal, networkCode, saidBy } from './org-errors.ts';

/**
 * Why a request to an API of the org failed.
 *
 * - `unreachable`: no answer came. `code` is the code of the network failure.
 * - `session`: the org does not accept the session, and it could not be renewed.
 * - `refused`: the org answered and said no. `code` is its code, such as `INVALID_TYPE`, and the message is
 *   what it said, without the code. An answer too long to be read as one text is refused too, with the code
 *   `ANSWER_TOO_LARGE` (decision record 0137): asking for the same again would give the same answer. So is the zip
 *   file of a retrieve that did not arrive and that Salesforce no longer holds, with the code `ZIP_NOT_RECEIVED`
 *   (decision record 0221, `metadata-api.ts`).
 */
export class MetadataRequestError extends Error {
  readonly kind: 'unreachable' | 'session' | 'refused';
  readonly code: string | null;

  constructor(kind: MetadataRequestError['kind'], code: string | null, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'MetadataRequestError';
    this.kind = kind;
    this.code = code;
  }
}

/** The numbers a request is made with. */
export interface RequestLimits {
  /** The time limit of a request, from sending it to the end of its answer, in milliseconds. */
  readonly requestMs: number;
  /** How often a request that got no answer is made again. */
  readonly repeats: number;
  /** The pause before a request is made again, in milliseconds. It doubles each time. */
  readonly repeatAfterMs: number;
}

/** One HTTP request, as the client of the Salesforce library hands it to what sends it. */
interface HttpRequest {
  readonly method: string;
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
}

/** The answer to a request, read to its end. The names of its headers are in small letters. */
interface HttpAnswer {
  readonly statusCode: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

/** What sends the requests of the client of the Salesforce library. */
interface Transport {
  readonly httpRequest: (request: HttpRequest, options?: object) => unknown;
}

/** What a connection of the Salesforce library knows of the key its session is bound to. */
export type Bound = Pick<Connection, 'getAuthHeaders' | 'recordDpopNonce'>;

/** The connections to one org. */
export interface OrgHttp {
  /** What the client of the Salesforce library sends a request of this connection with, within this time limit. */
  transport(connection: Bound, timeout: number): Transport;
  /** True once `close` was called. */
  readonly closed: boolean;
  /** Ends the connections. A request that is under way fails, and no further one is made. */
  close(): Promise<void>;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The code of a fault, without the prefix Salesforce puts before it (`sf:INVALID_TYPE`). */
function faultCode(thrown: unknown): string | null {
  const code = (thrown as { errorCode?: unknown } | null)?.errorCode;
  if (typeof code !== 'string') return null;
  const bare = code.slice(code.lastIndexOf(':') + 1);
  return /^[A-Z][A-Z0-9_]*$/.test(bare) ? bare : null;
}

/**
 * The answers of a gateway before the org, and of an org that is not there for the moment. They are failures to
 * reach the org, not answers of it, and the request is made again.
 */
const NOT_THERE = /^(?:ERROR_HTTP_(?:420|429|5\d\d)|SERVER_UNAVAILABLE)$/;

/**
 * The proxy the Salesforce libraries use for their requests. They take the first of these variables that is set,
 * also if it is set to nothing, which stands for no proxy.
 */
function proxyOfProcess(): string | undefined {
  const { env } = process;
  const value = env['https_proxy'] ?? env['http_proxy'] ?? env['HTTPS_PROXY'] ?? env['HTTP_PROXY'];
  return value === undefined || value === '' ? undefined : value;
}

/** The header of the session in a request to the Metadata API, as the client of the Salesforce library writes it. */
const SESSION_HEADER = /<SessionHeader><sessionId>[^<]*<\/sessionId><\/SessionHeader>/;

/**
 * The request with the proof that it was made by who holds the key of the session, or `null` where the session is not
 * bound to a key. A proof is for one request: each one that is sent has its own.
 *
 * The REST API reads the proof from a header beside the session. The Metadata API reads the session from the message,
 * and the proof from an element behind it. The message can be older than the session, which another request can have
 * renewed since, so the session that the proof is for is written into it.
 */
function withProof(connection: Bound, request: HttpRequest): HttpRequest | null {
  const { DPoP: proof, Authorization: session } = connection.getAuthHeaders(request.method, request.url);
  if (proof === undefined || session === undefined) return null;
  const { body } = request;
  if (body !== undefined && SESSION_HEADER.test(body)) {
    const id = session.replace(/^\S+ /, '').replace(/[&<>]/g, (char) => `&#${String(char.charCodeAt(0))};`);
    const proven = body.replace(
      SESSION_HEADER,
      () =>
        `<SessionHeader><sessionId>${id}</sessionId></SessionHeader><DpopProofHeader><proof>${proof}</proof></DpopProofHeader>`,
    );
    return { ...request, headers: withoutHeaders(request.headers, ['authorization', 'content-length']), body: proven };
  }
  const headers = { ...withoutHeaders(request.headers, ['authorization']), Authorization: session, DPoP: proof };
  return { ...request, headers };
}

/** The headers without those of these names, which are written in small letters. */
function withoutHeaders(headers: HttpRequest['headers'], names: readonly string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(headers ?? {}).filter(([name]) => !names.includes(name.toLowerCase())));
}

/**
 * True where the org refused a request only because its proof lacks the text the org wants in it. The org sends the
 * text along (`DPoP-Nonce`). The Metadata API refuses with the status 500, as it does for every fault.
 */
function asksForNonce({ statusCode, headers, body }: HttpAnswer): boolean {
  return (
    (statusCode === 400 || statusCode === 401 || statusCode === 500) &&
    `${headers['www-authenticate'] ?? ''} ${body}`.toLowerCase().includes('use_dpop_nonce')
  );
}

/** How often the client can renew the session for one request before it is given up. */
const MOST_RENEWALS = 2;

/** True where the client of the Salesforce library takes an answer as one that a renewed session changes. */
const asksForSession = ({ statusCode, body }: Pick<HttpAnswer, 'statusCode' | 'body'>): boolean =>
  statusCode === 401 || (statusCode === 500 && body.includes(':INVALID_SESSION_ID</faultcode>'));

/**
 * What looks at each answer to a request, and fails where the org refused the request for its session each time the
 * client has renewed it. The client sends a request again once it has renewed the session, as often as the org refuses
 * it: for ever, where the org takes no renewed session either. It hands over the same object each time.
 */
function renewalLimit(): (request: object, answer: Pick<HttpAnswer, 'statusCode' | 'body'>) => void {
  const renewals = new WeakMap<object, number>();
  return (request, answer) => {
    if (!asksForSession(answer)) return;
    const renewed = renewals.get(request) ?? 0;
    if (renewed === MOST_RENEWALS) {
      throw new MetadataRequestError(
        'session',
        'INVALID_SESSION_ID',
        'The org does not accept the session, also once renewed.',
      );
    }
    renewals.set(request, renewed + 1);
  };
}

/**
 * What the client of the Salesforce library sends a request of this connection with by itself, with the limit on the
 * renewals of the session (`MOST_RENEWALS`).
 */
export function limitedTransport(connection: Pick<Connection, '_transport'>): Transport {
  const own = connection._transport;
  const look = renewalLimit();
  return {
    httpRequest: (request, options) => {
      const sent = own.httpRequest(request as Parameters<typeof own.httpRequest>[0], options);
      const answer = sent.then((got) => {
        look(request, got);
        return got;
      });
      return Object.assign(answer, { stream: () => sent.stream() });
    },
  };
}

/** The pause before the library is asked again for a proof that it did not give while it renewed the session. */
const UNPROVEN_MS = 100;

/** The most characters a text of Node.js can hold: an answer must fit in one to be read. */
const ANSWER_CHARS = constants.MAX_STRING_LENGTH;

/** The failure of an answer that is longer than the `most` characters it can have to be read. */
function tooLarge(most: number): MetadataRequestError {
  return new MetadataRequestError(
    'refused',
    'ANSWER_TOO_LARGE',
    `The answer of the org holds more than the ${most.toLocaleString('en-US')} characters that can be read as one text.`,
  );
}

/**
 * Reads the body of an answer as one text, as `text()` of the answer does: as UTF-8, without a mark of the order of
 * its bytes at the start. The characters are counted as they come, after the body was unpacked where the org packed
 * it, and once there are more than `most`, nothing more is fetched and the answer is refused with
 * `ANSWER_TOO_LARGE`. So no answer is held in full before it is found too long, also where its header gives no length
 * or the length of the packed body.
 */
export async function readText(body: ReadableStream<Uint8Array> | null, most: number): Promise<string> {
  if (body === null) return '';
  const decoder = new TextDecoder('utf-8');
  const parts: string[] = [];
  let length = 0;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const part = done ? decoder.decode() : decoder.decode(value, { stream: true });
      length += part.length;
      if (length > most) {
        await reader.cancel();
        throw tooLarge(most);
      }
      parts.push(part);
      if (done) return parts.join('');
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Opens the connections that requests to one org are sent over. They go the way those of the Salesforce libraries go.
 * An answer of more than `answerChars` characters is not read to its end: its request fails with `ANSWER_TOO_LARGE`
 * (`readText`).
 */
export async function openOrgHttp(answerChars: number = ANSWER_CHARS): Promise<OrgHttp> {
  const { fetch, Agent, ProxyAgent } = await loadUndici();
  const proxy = proxyOfProcess();
  const dispatcher =
    proxy === undefined
      ? new Agent({ connect: { allowH2: false } })
      : new ProxyAgent({ uri: proxy, requestTls: { allowH2: false } });
  let closed = false;
  const look = renewalLimit();

  /** Sends one HTTP request and reads the whole answer, until `signal` ends it. */
  const send = async (request: HttpRequest, signal: AbortSignal): Promise<HttpAnswer> => {
    const response = await fetch(request.url, {
      method: request.method,
      ...(request.headers === undefined ? {} : { headers: { ...request.headers } }),
      ...(request.body === undefined ? {} : { body: request.body }),
      // The session is sent to the address that issued it and to no other.
      redirect: 'manual',
      signal,
      dispatcher,
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new MetadataRequestError('refused', 'REDIRECT', 'The org answered with a redirect.');
    }
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });
    const body = await readText(response.body, answerChars);
    return { statusCode: response.status, headers, body };
  };

  return {
    /**
     * Sends one HTTP request and reads the whole answer, within one time limit. With a session that is bound to a key,
     * the request is sent once more where the org wants a text of its own in the proof. A request that the org refuses
     * for its session each time the client has renewed it fails (`MOST_RENEWALS`).
     */
    transport: (connection, timeout) => ({
      httpRequest: (request) => {
        const signal = AbortSignal.timeout(timeout);
        const sendProven = async (
          proven: HttpRequest | null,
        ): Promise<{ readonly got: HttpAnswer; readonly wantsNonce: boolean }> => {
          const got = await send(proven ?? request, signal);
          const nonce = got.headers['dpop-nonce'] ?? '';
          if (proven === null || nonce === '') return { got, wantsNonce: false };
          connection.recordDpopNonce(nonce);
          return { got, wantsNonce: asksForNonce(got) };
        };
        // While another request renews the session, the library has a new session and gives no proof for the old one.
        const provenAgain = async (): Promise<HttpRequest> => {
          for (;;) {
            const proven = withProof(connection, request);
            if (proven !== null) return proven;
            signal.throwIfAborted();
            await pause(UNPROVEN_MS);
          }
        };
        const answer = (async () => {
          const first = await sendProven(withProof(connection, request));
          const { got } = first.wantsNonce ? await sendProven(await provenAgain()) : first;
          look(request, got);
          return got;
        })();
        // The client asks for a stream beside the answer, and reads nothing from it.
        return Object.assign(answer, { stream: () => new PassThrough() });
      },
    }),
    get closed() {
      return closed;
    },
    close: async () => {
      closed = true;
      await dispatcher.destroy();
    },
  };
}

/** What was thrown by a request, as the failure it is. */
export function requestFailure(error: unknown): MetadataRequestError {
  if (error instanceof MetadataRequestError) return error;
  const network = networkCode(error);
  if (network !== null) {
    return new MetadataRequestError(
      'unreachable',
      network,
      network === 'TIMEOUT' ? 'The org did not answer in time.' : `The org could not be reached (${network}).`,
      error,
    );
  }
  const code = faultCode(error);
  if (code === 'INVALID_SESSION_ID' || isFailedRenewal(error)) {
    return new MetadataRequestError('session', code, 'The org does not accept the session.', error);
  }
  if (code !== null && NOT_THERE.test(code)) {
    const status = code.replace('ERROR_HTTP_', 'HTTP_');
    return new MetadataRequestError('unreachable', status, `The org could not be reached (${status}).`, error);
  }
  // Salesforce begins the sentence of a fault with its code. The code has a field of its own here.
  const said = saidBy(error);
  const words = code !== null && said.startsWith(`${code}:`) ? said.slice(code.length + 1).trimStart() : said;
  return new MetadataRequestError('refused', code, words, error);
}

/**
 * Makes a request, and again if no answer came. `send` makes it once and throws a `MetadataRequestError` when it
 * fails.
 */
export async function repeated<T>(http: OrgHttp, limits: RequestLimits, send: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      if (http.closed) {
        throw new MetadataRequestError('unreachable', 'CLOSED', 'The connection to the org was closed.');
      }
      return await send();
    } catch (error) {
      const again =
        error instanceof MetadataRequestError &&
        error.kind === 'unreachable' &&
        attempt < limits.repeats &&
        !http.closed;
      if (!again) throw error;
      await pause(limits.repeatAfterMs * 2 ** attempt);
    }
  }
}
