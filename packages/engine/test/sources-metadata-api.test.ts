import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { OrgSource } from '../src/core/config/config.ts';
import {
  isAboutTheOrg,
  metadataApi,
  MetadataRequestError,
  type MetadataApi,
  type MetadataApiLimits,
} from '../src/sources/metadata-api.ts';
import { connectToOrg } from '../src/sources/org.ts';
import { readText } from '../src/sources/org-http.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import { metadataFromSource, soapFault } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';

const FIXTURE = join(import.meta.dirname, '../../../fixtures/billing-sfdx/force-app');
const ORG_ID = '00Dxx0000000001EAA';
const source: OrgSource = {
  name: 'prod',
  kind: 'org',
  description: null,
  orgId: ORG_ID,
  loginUrl: null,
  excludeTypes: [],
};
const FAST = { requestMs: 2_000, zipMs: 2_000, repeats: 1, repeatAfterMs: 10 };

let mock: MockOrg;
const opened: MetadataApi[] = [];

async function api(limits: MetadataApiLimits = FAST): Promise<MetadataApi> {
  await seedCliLogin({ username: 'dev@example.com', orgId: ORG_ID, instanceUrl: mock.url, accessToken: 'the-session' });
  mock.sessions.add('the-session');
  const session = await connectToOrg(source, undefined, {});
  const one = await metadataApi(session.connection, session.apiVersion, limits);
  opened.push(one);
  return one;
}

async function failure(work: () => Promise<unknown>): Promise<MetadataRequestError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof MetadataRequestError) return error;
    throw error;
  }
  throw new Error('Expected a failure.');
}

beforeAll(async () => {
  mock = await startMockOrg({ versions: ['65.0', '66.0'] });
});
afterAll(async () => {
  await mock.close();
});
afterEach(async () => {
  await Promise.all(opened.splice(0).map((one) => one.close()));
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.intercept = null;
  mock.metadata = null;
  await forgetCliLogins();
});

describe('the requests to the Metadata API', () => {
  it('asks which types the org has, with the parts of each', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    mock.metadata.emptyTypes.push('Report');
    const metadata = await api();
    expect(metadata.apiVersion).toBe('66.0');
    const types = await metadata.describe();
    expect(types.map((type) => type.name).sort()).toEqual([
      'ApexClass',
      'ApexComponent',
      'ApexPage',
      'ApexTrigger',
      'AuraDefinitionBundle',
      'CustomApplication',
      'CustomLabels',
      'CustomMetadata',
      'CustomObject',
      'CustomPermission',
      'CustomTab',
      'EmailTemplate',
      'ExternalCredential',
      'FlexiPage',
      'Flow',
      'FlowDefinition',
      'GlobalValueSet',
      'Layout',
      'LightningComponentBundle',
      'MutingPermissionSet',
      'NamedCredential',
      'PermissionSet',
      'PermissionSetGroup',
      'Profile',
      'QuickAction',
      'Report',
      'ReportType',
      'Workflow',
    ]);
    expect(types.find((type) => type.name === 'CustomLabels')?.children).toEqual(['CustomLabel']);
    expect(types.find((type) => type.name === 'CustomObject')?.children).toContain('CustomField');
    expect(types.find((type) => type.name === 'Report')?.inFolder).toBe(true);
    expect(types.find((type) => type.name === 'ApexClass')).toEqual({
      name: 'ApexClass',
      inFolder: false,
      children: [],
      directory: 'classes',
    });
    expect(mock.requests.at(-1)?.path).toBe('/services/Soap/m/66.0');
  });

  it('lists the components of a type as the org states them', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    const triggers = await metadata.list('ApexTrigger');
    expect(triggers.map((one) => one.fullName).sort()).toEqual([
      'InvoiceLineLimit',
      'InvoiceLineTrigger',
      'InvoiceTrigger',
    ]);
    const trigger = triggers.find((one) => one.fullName === 'InvoiceTrigger');
    expect(trigger).toMatchObject({
      type: 'ApexTrigger',
      fullName: 'InvoiceTrigger',
      namespacePrefix: null,
      manageableState: 'unmanaged',
    });
    expect(trigger?.id).toMatch(/^0A/);
    expect(trigger?.lastModifiedAt).toMatch(/^2026-02-0\dT08:30:00\.000Z$/);
    const fields = await metadata.list('CustomField');
    expect(fields.map((field) => field.fullName)).toContain('Invoice__c.Amount__c');
    expect(await metadata.list('Report')).toEqual([]);
  });

  it('says that the org refused, with the code of the org', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    mock.metadata.failing.add('ApexClass');
    const metadata = await api();
    const error = await failure(() => metadata.list('ApexClass'));
    expect(error).toMatchObject({ kind: 'refused', code: 'INVALID_TYPE' });
    // The org begins its sentence with the code. The code is said once, in its own field.
    expect(error.message).toBe('Cannot use: ApexClass in this organization');
  });

  it('says that the session is not accepted', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    mock.sessions.clear();
    expect(await failure(() => metadata.describe())).toMatchObject({ kind: 'session', code: 'INVALID_SESSION_ID' });
  });

  it('starts a retrieve of named members and reads its state, with and without the zip file', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    const id = await metadata.startRetrieve([
      { type: 'ApexTrigger', fullName: 'InvoiceTrigger' },
      { type: 'CustomObject', fullName: 'Invoice__c' },
      { type: 'CustomObject', fullName: 'Gone__c' },
    ]);
    expect(id).toMatch(/^09S/);
    expect(mock.metadata.retrieves).toEqual([
      ['ApexTrigger:InvoiceTrigger', 'CustomObject:Invoice__c', 'CustomObject:Gone__c'],
    ]);
    expect(await metadata.retrieveState(id, false)).toMatchObject({ done: false, status: 'InProgress', zip: null });
    const done = await metadata.retrieveState(id, false);
    expect(done).toMatchObject({ done: true, status: 'Succeeded', succeeded: true, zip: null, errorCode: null });
    expect(done.problems).toEqual(["Entity of type 'CustomObject' named 'Gone__c' cannot be found"]);
    const withZip = await metadata.retrieveState(id, true);
    // A zip file starts with the letters PK.
    expect(
      Buffer.from(withZip.zip ?? [])
        .subarray(0, 2)
        .toString('latin1'),
    ).toBe('PK');
  });

  it('says that a zip file did not arrive where the org no longer holds it when it is asked again', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api({ requestMs: 2_000, zipMs: 2_000, repeats: 1, repeatAfterMs: 5 });
    const { metadata: held } = mock;
    const ended = async (): Promise<string> => {
      const id = await metadata.startRetrieve([{ type: 'ApexTrigger', fullName: 'InvoiceTrigger' }]);
      while (!(await metadata.retrieveState(id, false)).done);
      return id;
    };
    const NOT_RECEIVED =
      /^The request for the zip file of the retrieve got no answer \(([A-Z_0-9]+)\), and Salesforce hands a zip file out once: asked again, it no longer held the result \(INVALID_LOCATOR\)\.$/;

    // The org hands a zip file out once: asked a second time, it refuses. A request without the zip file is
    // answered as before.
    const twice = await ended();
    expect((await metadata.retrieveState(twice, true)).zip).not.toBeNull();
    expect(await failure(() => metadata.retrieveState(twice, true))).toMatchObject({
      kind: 'refused',
      code: 'INVALID_LOCATOR',
    });
    expect(await metadata.retrieveState(twice, false)).toMatchObject({ done: true, zip: null });

    // The zip file is cut on its way. The request is made again, and the refusal then says why no zip file is there.
    const cut = await ended();
    let zips = 0;
    mock.intercept = async (request) => {
      if (!request.body.includes('<includeZip>true</includeZip>')) return undefined;
      zips += 1;
      return zips === 1 ? { ...(await held.answer(request.body)), halfway: 'cut' } : undefined;
    };
    const error = await failure(() => metadata.retrieveState(cut, true));
    expect(error).toMatchObject({ kind: 'refused', code: 'ZIP_NOT_RECEIVED' });
    expect(error.message).toMatch(NOT_RECEIVED);
    expect(zips).toBe(2);
    // The request that got no answer is of that call alone: the same refusal, asked for anew, says nothing of a zip
    // file that did not arrive.
    mock.intercept = null;
    expect(await failure(() => metadata.retrieveState(cut, true))).toMatchObject({
      kind: 'refused',
      code: 'INVALID_LOCATOR',
    });

    // A request for the zip file that the org never took is made again, and answered.
    const late = await ended();
    zips = 0;
    mock.intercept = (request) => {
      if (!request.body.includes('<includeZip>true</includeZip>')) return undefined;
      zips += 1;
      return zips === 1 ? { status: 503, type: 'text/html', body: '<html>Service Unavailable</html>' } : undefined;
    };
    expect((await metadata.retrieveState(late, true)).zip).not.toBeNull();
    expect(zips).toBe(2);

    // Another refusal after a request that got no answer is that refusal.
    const other = await ended();
    zips = 0;
    mock.intercept = async (request) => {
      if (!request.body.includes('<includeZip>true</includeZip>')) return undefined;
      zips += 1;
      return zips === 1
        ? { ...(await held.answer(request.body)), halfway: 'cut' }
        : soapFault('UNKNOWN_EXCEPTION', 'An unexpected error occurred.');
    };
    expect(await failure(() => metadata.retrieveState(other, true))).toMatchObject({
      kind: 'refused',
      code: 'UNKNOWN_EXCEPTION',
    });

    // A request without the zip file loses none: the refusal of the request that is made again stays as it is.
    const plain = await ended();
    let states = 0;
    mock.intercept = async (request) => {
      if (!request.body.includes('<includeZip>false</includeZip>')) return undefined;
      states += 1;
      return states === 1
        ? { ...(await held.answer(request.body)), halfway: 'cut' }
        : soapFault('INVALID_LOCATOR', 'The result is not held any more.');
    };
    expect(await failure(() => metadata.retrieveState(plain, false))).toMatchObject({
      kind: 'refused',
      code: 'INVALID_LOCATOR',
    });
    expect(states).toBe(2);
  });

  it('names each request for a zip file that got no answer, in order, where more than one did', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api({ requestMs: 2_000, zipMs: 300, repeats: 2, repeatAfterMs: 5 });
    const { metadata: held } = mock;
    const id = await metadata.startRetrieve([{ type: 'ApexTrigger', fullName: 'InvoiceTrigger' }]);
    while (!(await metadata.retrieveState(id, false)).done);
    let zips = 0;
    // The zip file does not arrive in time, the request that is made again is answered by something in front of the
    // org, and the third reaches the org, which no longer holds the zip file.
    mock.intercept = async (request) => {
      if (!request.body.includes('<includeZip>true</includeZip>')) return undefined;
      zips += 1;
      if (zips === 1) return { ...(await held.answer(request.body)), halfway: 'stall' };
      return zips === 2 ? { status: 503, type: 'text/html', body: '<html>Service Unavailable</html>' } : undefined;
    };
    const error = await failure(() => metadata.retrieveState(id, true));
    expect(error).toMatchObject({ kind: 'refused', code: 'ZIP_NOT_RECEIVED' });
    expect(error.message).toBe(
      'The request for the zip file of the retrieve got no answer (TIMEOUT, then HTTP_503), and Salesforce hands a zip file out once: asked again, it no longer held the result (INVALID_LOCATOR).',
    );
    expect(zips).toBe(3);
  }, 20_000);

  it('reports a retrieve that Salesforce failed, with its code', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    mock.metadata.maxFiles = 1;
    mock.metadata.pollsBeforeDone = 0;
    const metadata = await api();
    const id = await metadata.startRetrieve([
      { type: 'ApexTrigger', fullName: 'InvoiceTrigger' },
      { type: 'CustomObject', fullName: 'Invoice__c' },
    ]);
    const state = await metadata.retrieveState(id, false);
    expect(state).toMatchObject({ done: true, status: 'Failed', succeeded: false, errorCode: 'LIMIT_EXCEEDED' });
    expect(state.errorMessage).toContain('Too many files');
  });

  it('follows no redirect: the session goes to the org and nowhere else', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    const before = mock.requests.length;
    mock.intercept = (request) =>
      request.path.startsWith('/services/Soap/')
        ? { status: 302, body: '', type: 'text/plain', headers: { location: `${mock.url}/elsewhere` } }
        : undefined;
    expect(await failure(() => metadata.describe())).toMatchObject({ kind: 'refused', code: 'REDIRECT' });
    expect(mock.requests.slice(before).map((request) => request.path)).toEqual(['/services/Soap/m/66.0']);
  });

  it('refuses an answer too long to be read as one text, and stops reading it at the limit', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api({ ...FAST, answerChars: 100 });
    const tooLong = 'The answer of the org holds more than the 100 characters that can be read as one text.';
    // The answer of the mock org has no length in its header: it is read up to the limit.
    const read = await failure(() => metadata.describe());
    expect(read).toMatchObject({ kind: 'refused', code: 'ANSWER_TOO_LARGE', message: tooLong });
    // Packed, its length in the header is far below the limit, and what counts is the text it unpacks to.
    mock.intercept = (request) =>
      request.path.startsWith('/services/Soap/')
        ? { status: 200, type: 'text/xml', body: 'x'.repeat(10_000), packed: true }
        : undefined;
    expect(await failure(() => metadata.describe())).toMatchObject({ code: 'ANSWER_TOO_LARGE', message: tooLong });
    // An answer that never ends is refused once more than the limit came, and not when its time is up.
    mock.intercept = (request) =>
      request.path.startsWith('/services/Soap/')
        ? { status: 200, type: 'text/xml', body: 'x'.repeat(400), halfway: 'stall' }
        : undefined;
    const started = Date.now();
    expect(await failure(() => metadata.describe())).toMatchObject({ code: 'ANSWER_TOO_LARGE', message: tooLong });
    expect(Date.now() - started).toBeLessThan(FAST.requestMs);
    // Within the limit, the same API reads as before, also an answer that is packed.
    const wide = await api({ ...FAST, answerChars: 10_000_000 });
    mock.intercept = null;
    const types = await wide.describe();
    expect(types.length).toBeGreaterThan(0);
    const org = mock.metadata;
    mock.intercept = async (request) =>
      request.path.startsWith('/services/Soap/m/') ? { ...(await org.answer(request.body)), packed: true } : undefined;
    expect(await wide.describe()).toEqual(types);
  });

  // This test and the next keep a limit of 20 seconds on every platform, also on Windows, where the limit of the
  // others is 60. They start no program, and they wait for a time limit of the code: should it stop working, they
  // fail after 20 seconds.
  it('gives up on a request that gets no answer in time, after asking once more', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    const before = mock.requests.length;
    mock.stall = true;
    try {
      expect(await failure(() => metadata.list('ApexClass'))).toMatchObject({ kind: 'unreachable', code: 'TIMEOUT' });
    } finally {
      mock.stall = false;
    }
    expect(mock.requests.slice(before)).toHaveLength(2);
  }, 20_000);

  it('limits the time of the whole answer, not only the time until it starts', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api({ requestMs: 300, zipMs: 300, repeats: 0, repeatAfterMs: 10 });
    const { metadata: held } = mock;
    // The org starts its answer at once and never ends it.
    mock.intercept = async (request) =>
      request.path.startsWith('/services/Soap/')
        ? { ...(await held.answer(request.body)), halfway: 'stall' }
        : undefined;
    const started = Date.now();
    expect(await failure(() => metadata.describe())).toMatchObject({ kind: 'unreachable', code: 'TIMEOUT' });
    expect(Date.now() - started).toBeLessThan(5_000);
  }, 20_000);

  it('reports a connection that is cut in the middle of an answer, after asking once more', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    const { metadata: held } = mock;
    const before = mock.requests.length;
    mock.intercept = async (request) =>
      request.path.startsWith('/services/Soap/') ? { ...(await held.answer(request.body)), halfway: 'cut' } : undefined;
    const error = await failure(() => metadata.list('ApexClass'));
    expect(error.kind).toBe('unreachable');
    // The code is the one of the system or of the HTTP client, which differs between systems.
    expect(error.code).toMatch(/^[A-Z_]+$/);
    expect(mock.requests.slice(before)).toHaveLength(2);

    // The next request is answered: nothing of the cut one is left behind.
    mock.intercept = null;
    expect(await metadata.list('ApexTrigger')).toHaveLength(3);
  });

  it('takes the answer of a gateway for an org that is not there, and asks again', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api();
    const before = mock.requests.length;
    let answers = 0;
    mock.intercept = (request) => {
      if (!request.path.startsWith('/services/Soap/')) return undefined;
      answers += 1;
      return answers === 1
        ? { status: 503, type: 'text/html', body: '<html><body>Service Unavailable</body></html>' }
        : undefined;
    };
    expect(await metadata.list('ApexTrigger')).toHaveLength(3);
    expect(mock.requests.slice(before)).toHaveLength(2);

    mock.intercept = (request) =>
      request.path.startsWith('/services/Soap/')
        ? { status: 503, type: 'text/html', body: '<html><body>Service Unavailable</body></html>' }
        : undefined;
    expect(await failure(() => metadata.list('ApexTrigger'))).toMatchObject({
      kind: 'unreachable',
      code: 'HTTP_503',
      message: 'The org could not be reached (HTTP_503).',
    });
  });

  it('tells a refusal that holds for the whole org from one that is about what was asked for', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    mock.metadata.failing.add('ApexClass');
    const metadata = await api();
    expect(isAboutTheOrg(await failure(() => metadata.list('ApexClass')))).toBe(false);

    mock.intercept = (request) =>
      request.path.startsWith('/services/Soap/')
        ? soapFault('REQUEST_LIMIT_EXCEEDED', 'TotalRequests Limit exceeded.')
        : undefined;
    const limit = await failure(() => metadata.list('ApexTrigger'));
    expect(limit).toMatchObject({
      kind: 'refused',
      code: 'REQUEST_LIMIT_EXCEEDED',
      message: 'TotalRequests Limit exceeded.',
    });
    expect(isAboutTheOrg(limit)).toBe(true);
    // The org is not asked again: it has answered.
    expect(mock.requests.filter((request) => request.path.startsWith('/services/Soap/'))).toHaveLength(2);
  });

  it('ends a request that is under way when it is closed, and makes no further one', async () => {
    mock.metadata = await metadataFromSource(FIXTURE);
    const metadata = await api({ requestMs: 10_000, zipMs: 10_000, repeats: 0, repeatAfterMs: 10 });
    mock.stall = true;
    try {
      const underWay = failure(() => metadata.list('ApexClass'));
      while (!mock.requests.some((request) => request.path.startsWith('/services/Soap/'))) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      await metadata.close();
      expect((await underWay).kind).toBe('unreachable');
    } finally {
      mock.stall = false;
    }
    const asked = mock.requests.length;
    expect(await failure(() => metadata.describe())).toMatchObject({ kind: 'unreachable', code: 'CLOSED' });
    expect(mock.requests).toHaveLength(asked);
  });
});

describe('readText', () => {
  /** A body that hands out these bytes, one piece at a time, and says whether it was cancelled. */
  function body(...pieces: number[][]): { stream: ReadableStream<Uint8Array>; cancelled: () => boolean } {
    let cancelled = false;
    const queue = pieces.map((piece) => Uint8Array.from(piece));
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = queue.shift();
        if (next === undefined) controller.close();
        else controller.enqueue(next);
      },
      cancel() {
        cancelled = true;
      },
    });
    return { stream, cancelled: () => cancelled };
  }
  const bytes = (text: string): number[] => [...Buffer.from(text, 'utf8')];

  it('reads a body as text() does: UTF-8 across the pieces, without the mark of the order of bytes', async () => {
    // "é" is two bytes, and "😀" four, which make two characters: each is cut between two pieces.
    const all = bytes('\uFEFFaé😀b');
    expect(await readText(body(all.slice(0, 5), all.slice(5, 7), all.slice(7)).stream, 5)).toBe('aé😀b');
    expect(await new Response(Uint8Array.from(all)).text()).toBe('aé😀b');
    expect(await readText(null, 5)).toBe('');
    expect(await readText(body().stream, 0)).toBe('');
  });

  it('refuses a body of more characters than the limit, and fetches nothing more of it', async () => {
    const long = body(bytes('abc'), bytes('déf'), bytes('ghi'));
    await expect(readText(long.stream, 5)).rejects.toMatchObject({
      kind: 'refused',
      code: 'ANSWER_TOO_LARGE',
      message: 'The answer of the org holds more than the 5 characters that can be read as one text.',
    });
    expect(long.cancelled()).toBe(true);
    // Six characters in seven bytes fit a limit of six.
    expect(await readText(body(bytes('abc'), bytes('déf')).stream, 6)).toBe('abcdéf');
  });
});
