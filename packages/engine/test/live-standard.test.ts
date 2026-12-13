/*
 * The step "standard" of the live-org workflow (`live/describe-standard.ts`, decision record 0186): it creates a
 * scratch org, describes the objects it lists whose names hold no `__`, deletes the org and hands over the model of the
 * standard objects, and the form that model is checked by (`live/standard-model.ts`). Mock orgs stand in for the Dev
 * Hub and the scratch org, and a stand-in creates and deletes the org.
 */
import { spawn } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ObjectDescription } from '../src/sources/describe.ts';
import type { OrgSession } from '../src/sources/org.ts';
import { seedCliLogin } from './helpers/cli-logins.ts';
import { startMockOrg, type MockAnswer, type MockOrg } from './helpers/mock-org.ts';
import { tempDirs } from './helpers/store.ts';
import {
  DEFINITION_FILE,
  describeStandard,
  FEATURE_SIGNS,
  featureLine,
  standardDefinition,
} from './live/describe-standard.ts';
import { publicLog, type PublicLog } from './live/public-log.ts';
import type { ScratchOrgs } from './live/scratch-org.ts';
import { MODEL_FORM, modelProblems, modelText, standardModel, type StandardModel } from './live/standard-model.ts';

const HUB_ID = '00Dxx0000000004EAA';
const SCRATCH_ID = '00Dxx0000000005EAA';
const HUB_USER = 'hub.user@orglens-hub.example';
const CLIENT_ID = '3MVG9clientidofthedevhub';
const SCRATCH_USER = 'test-standard@orglens-scratch.example';
const SCRATCH_SESSION = 'scratch-org-session';
const ROOT = join(import.meta.dirname, '../../..');

/** A definition of the scratch org of these tests. */
const DEFINITION = JSON.stringify({
  orgName: 'Hearth',
  edition: 'Enterprise',
  features: ['PersonAccounts', 'MultiCurrency', 'Communities'],
  settings: { communitiesSettings: { enableNetworksEnabled: true } },
});

/** A key pair made for the test. No key is ever kept in the repository. */
const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const plain = (name: string, type = 'string') => ({ name, type, referenceTo: [], relationshipName: null });
const lookup = (name: string, to: string[], relationshipName: string) => ({
  name,
  type: 'reference',
  referenceTo: to,
  relationshipName,
});

/**
 * The objects the mock scratch org describes, as the REST API answers: a standard object with a custom field and a
 * lookup to a custom object, which the model leaves out, a custom object, which it does not describe, and labels and
 * values of picklists, which the description of the engine drops.
 */
const DESCRIPTIONS: Readonly<Record<string, Record<string, unknown>>> = {
  Account: {
    name: 'Account',
    label: 'Account',
    fields: [
      { ...plain('Name'), label: 'Account Name', picklistValues: [] },
      plain('IsPersonAccount', 'boolean'),
      { ...plain('CurrencyIsoCode', 'picklist'), picklistValues: [{ value: 'EUR', label: 'Euro' }] },
      lookup('OwnerId', ['User'], 'Owner'),
      lookup('ParentId', ['Account'], 'Parent'),
      plain('Taper__c', 'double'),
      lookup('Hinged__c', ['Wick__c'], 'Hinged__r'),
    ],
    childRelationships: [
      { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
      { relationshipName: 'ChildAccounts', childSObject: 'Account', field: 'ParentId' },
      { relationshipName: 'Wicks__r', childSObject: 'Wick__c', field: 'Account__c' },
      // Without a name, a child relationship cannot be written in Apex.
      { relationshipName: null, childSObject: 'AccountHistory', field: 'AccountId' },
    ],
  },
  Contact: {
    name: 'Contact',
    fields: [
      lookup('AccountId', ['Account'], 'Account'),
      plain('LastName'),
      lookup('WhatId', ['Contact', 'Account'], 'What'),
    ],
    childRelationships: [],
  },
  Network: { name: 'Network', fields: [plain('Name')], childRelationships: [] },
  User: { name: 'User', fields: [plain('Username')], childRelationships: [] },
  Wick__c: { name: 'Wick__c', fields: [plain('Name')], childRelationships: [] },
};

const dirs = tempDirs();
let hub: MockOrg;
let scratch: MockOrg;
/** The objects the mock scratch org lists. */
let listed: string[];
/** Answers a test gives in the place of a description, by object. */
let answers: Map<string, MockAnswer | 'never'>;
/** What happened, in order: `created`, `described <object>`, `removed`, `handed`. */
let happened: string[];

const json = (value: unknown, status = 200): MockAnswer => ({ status, body: JSON.stringify(value) });

beforeAll(async () => {
  hub = await startMockOrg({ orgId: HUB_ID });
  scratch = await startMockOrg({ orgId: SCRATCH_ID });
});
afterAll(async () => {
  await hub.close();
  await scratch.close();
});
beforeEach(() => {
  hub.key = { username: HUB_USER, clientId: CLIENT_ID, publicKey: pair.publicKey };
  listed = ['Account', 'Contact', 'Network', 'User', 'Wick__c'];
  answers = new Map();
  happened = [];
  scratch.intercept = (request) => {
    if (request.method !== 'GET') return undefined;
    if (/^\/services\/data\/v\d+\.\d\/sobjects\/?$/.test(request.path)) {
      const answer = answers.get('(list)');
      if (answer === 'never') return new Promise(() => undefined);
      return (
        answer ?? json({ encoding: 'UTF-8', sobjects: listed.map((name) => ({ name, custom: name.endsWith('__c') })) })
      );
    }
    const object = /^\/services\/data\/v\d+\.\d\/sobjects\/([^/]+)\/describe\/?$/.exec(request.path)?.[1];
    if (object === undefined) return undefined;
    happened.push(`described ${object}`);
    const answer = answers.get(object);
    if (answer === 'never') return new Promise(() => undefined);
    if (answer !== undefined) return answer;
    const description = DESCRIPTIONS[object];
    return description === undefined
      ? json([{ errorCode: 'NOT_FOUND', message: 'The requested resource does not exist' }], 404)
      : json(description);
  };
});
afterEach(() => {
  for (const org of [hub, scratch]) {
    org.requests.length = 0;
    org.sessions.clear();
    org.intercept = null;
  }
  dirs.cleanUp();
});

/** The variables the workflow gives the step, for the mock Dev Hub. */
const environment = (): Record<string, string | undefined> => ({
  ...process.env,
  ORGLENS_JWT_DEV_HUB_LOGIN_URL: hub.url,
  ORGLENS_JWT_DEV_HUB_USERNAME: HUB_USER,
  ORGLENS_JWT_DEV_HUB_CLIENT_ID: CLIENT_ID,
  ORGLENS_JWT_DEV_HUB_KEY: pair.privateKey,
});

/** What must never stand in the output of the step or in the model. */
const secrets = (): string[] => [
  hub.url,
  scratch.url,
  '127.0.0.1',
  HUB_USER,
  'orglens-hub.example',
  SCRATCH_USER,
  'orglens-scratch.example',
  CLIENT_ID,
  HUB_ID,
  HUB_ID.slice(0, 15),
  SCRATCH_ID,
  SCRATCH_ID.slice(0, 15),
  SCRATCH_SESSION,
  'PRIVATE KEY',
];

/** Stand-ins for the Dev Hub: the creation leaves a login of the Salesforce CLI for the mock scratch org. */
function standIns(options: { failRemove?: boolean } = {}): {
  orgs: ScratchOrgs;
  created: { definition: unknown; apiVersion: string | null }[];
} {
  const created: { definition: unknown; apiVersion: string | null }[] = [];
  const orgs: ScratchOrgs = {
    create: async (_session: OrgSession, definition, apiVersion, signedUp, stage) => {
      created.push({ definition, apiVersion });
      stage('send request');
      signedUp(SCRATCH_USER);
      scratch.sessions.add(SCRATCH_SESSION);
      await seedCliLogin({
        username: SCRATCH_USER,
        orgId: SCRATCH_ID,
        instanceUrl: scratch.url,
        accessToken: SCRATCH_SESSION,
      });
      stage('done');
      happened.push('created');
      return SCRATCH_USER;
    },
    remove: () => {
      happened.push('removed');
      if (options.failRemove === true) return Promise.reject(new Error('not deleted'));
      return Promise.resolve('deleted');
    },
  };
  return { orgs, created };
}

/** Runs the step and returns its log and what it handed over. */
async function step(
  options: {
    failRemove?: boolean;
    describeMs?: number;
    definition?: string;
    env?: Record<string, string | undefined>;
  } = {},
): Promise<{
  log: PublicLog;
  text: string;
  handed: string[];
  created: { definition: unknown; apiVersion: string | null }[];
}> {
  const log = publicLog(() => undefined);
  const handed: string[] = [];
  const { orgs, created } = standIns(options);
  await describeStandard(
    log,
    (text) => {
      handed.push(text);
      happened.push('handed');
      return Promise.resolve();
    },
    {
      env: options.env ?? environment(),
      tmp: dirs.next(),
      scratchOrgs: orgs,
      definition: options.definition ?? DEFINITION,
      run: 77,
      limits: { repeats: 0, repeatAfterMs: 0, requestMs: 5_000 },
      ...(options.describeMs === undefined ? {} : { describeMs: options.describeMs }),
    },
  );
  return { log, text: log.lines.join('\n'), handed, created };
}

const timeless = (text: string): string => text.replace(/After \d+\.\d s/g, 'After N s');

function expectNoSecret(text: string): void {
  for (const secret of secrets()) expect(text).not.toContain(secret);
}

describe('the step that takes the standard model from a scratch org', { timeout: 60_000 }, () => {
  it('describes the standard objects the org lists, deletes the org, and then hands over the model', async () => {
    const run = await step();
    expect(run.log.failed).toBe(false);
    expect(timeless(run.text).split('\n')).toEqual([
      'The definition fixtures/standard-model/scratch-def.json asks for the edition Enterprise and 3 features: PersonAccounts, MultiCurrency, Communities.',
      expect.stringMatching(/^After N s: logged in to the Dev Hub, with API version \d+\.\d\.$/),
      'After N s: the library reports the stage "send request" of the creation of the scratch org.',
      'After N s: the library reports the stage "done" of the creation of the scratch org.',
      expect.stringMatching(/^After N s: the scratch org is created and logged in to, with API version \d+\.\d\.$/),
      'After N s: the scratch org lists 5 objects, of which 4 hold no "__" in their names and are described.',
      'After N s: 4 objects are described, in 4 requests. The org does not know 0, and gave no description of 0 for another reason.',
      expect.stringMatching(
        /^The model holds 4 objects, 10 fields and 2 child relationships, at API version \d+\.\d\. It leaves out 2 fields and 1 child relationships whose names hold "__"\.$/,
      ),
      'The sign of each feature in the model: Communities: Network found, MultiCurrency: Account.CurrencyIsoCode found, PersonAccounts: Account.IsPersonAccount found.',
      'After N s: the scratch org is deleted.',
      'The model is handed over.',
    ]);
    // The model is handed over only after the org is deleted. A custom object is never described.
    expect(happened).toEqual([
      'created',
      'described Account',
      'described Contact',
      'described Network',
      'described User',
      'removed',
      'handed',
    ]);
    expect(run.handed).toHaveLength(1);
    const text = run.handed[0] ?? '';
    expect(modelProblems(text)).toEqual([]);
    const model = JSON.parse(text) as StandardModel;
    expect(model.form).toBe(MODEL_FORM);
    expect(model.edition).toBe('Enterprise');
    expect(model.features).toEqual(['Communities', 'MultiCurrency', 'PersonAccounts']);
    expect(model.run).toBe(77);
    expect(model.apiVersion).toMatch(/^\d+\.0$/);
    expect(model.objects.map((object) => object.name)).toEqual(['Account', 'Contact', 'Network', 'User']);
    const account = model.objects[0];
    expect(account?.fields.map((field) => field.name)).toEqual([
      'CurrencyIsoCode',
      'IsPersonAccount',
      'Name',
      'OwnerId',
      'ParentId',
    ]);
    expect(account?.fields.find((field) => field.name === 'OwnerId')).toEqual(lookup('OwnerId', ['User'], 'Owner'));
    expect(account?.childRelationships).toEqual([
      { relationshipName: 'ChildAccounts', childSObject: 'Account', field: 'ParentId' },
      { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
    ]);
    // A lookup to several objects keeps them, sorted.
    expect(model.objects[1]?.fields.find((field) => field.name === 'WhatId')?.referenceTo).toEqual([
      'Account',
      'Contact',
    ]);
    // Labels and values of picklists are never kept.
    expect(text).not.toMatch(/label|Euro|EUR|picklistValues/);
    // The definition is sent as it is, at the API version of the library.
    expect(run.created).toEqual([{ definition: JSON.parse(DEFINITION) as unknown, apiVersion: null }]);
    expectNoSecret(run.text);
    expectNoSecret(text);
  });

  it('says which feature has no sign in the model, as a warning, and hands the model over', async () => {
    listed = ['Account', 'Contact', 'User'];
    const run = await step();
    expect(run.log.failed).toBe(false);
    expect(run.text).toContain(
      'The sign of each feature in the model: Communities: Network not found, MultiCurrency: Account.CurrencyIsoCode found, PersonAccounts: Account.IsPersonAccount found.',
    );
    expect(run.text).toContain(
      '::warning::The model lacks the sign of 1 feature. The scratch org may not have turned it on.',
    );
    expect(run.handed).toHaveLength(1);
  });

  it('leaves out an object the org lists and does not know, with a warning', async () => {
    listed = ['Account', 'Contact', 'Lantern', 'User'];
    const run = await step();
    expect(run.log.failed).toBe(false);
    expect(timeless(run.text)).toContain(
      'After N s: 3 objects are described, in 4 requests. The org does not know 1, and gave no description of 0 for another reason.',
    );
    expect(run.text).toContain(
      '::warning::The scratch org lists 1 object it says it does not know. The model does not hold them.',
    );
    expect((JSON.parse(run.handed[0] ?? '{}') as StandardModel).objects.map((object) => object.name)).toEqual([
      'Account',
      'Contact',
      'User',
    ]);
  });

  it('hands over nothing where the model lacks an object every org has', async () => {
    listed = ['Account', 'Contact', 'Network'];
    const run = await step();
    expect(run.log.failed).toBe(true);
    expect(run.text).toContain('::error::The model lacks objects every org has: User. No model is handed over.');
    expect(run.handed).toEqual([]);
    expect(happened.at(-1)).toBe('removed');
  });

  it('hands over nothing, and still deletes the org, where the org gives no list', async () => {
    answers.set(
      '(list)',
      json([{ errorCode: 'REQUEST_LIMIT_EXCEEDED', message: 'Total Requests Limit exceeded.' }], 403),
    );
    const run = await step();
    expect(run.log.failed).toBe(true);
    expect(run.text).toContain(
      '::error::The scratch org gave no list of its objects: REQUEST_LIMIT_EXCEEDED, after 1 request.',
    );
    expect(run.handed).toEqual([]);
    expect(happened).toEqual(['created', 'removed']);
    expect(run.text).not.toContain('Total Requests');
  });

  it('hands over nothing where a description fails for another reason than that the org does not know the object', async () => {
    answers.set('Contact', json([{ errorCode: 'UNKNOWN_EXCEPTION', message: 'An unexpected error occurred.' }], 500));
    const run = await step();
    expect(run.log.failed).toBe(true);
    expect(run.text).toMatch(/gave no description of [1-3] for another reason\./);
    expect(run.text).toContain(
      '::error::The scratch org did not describe every object it lists: UNKNOWN_EXCEPTION. No model is handed over.',
    );
    expect(run.handed).toEqual([]);
    expect(happened.at(-1)).toBe('removed');
  });

  it('deletes the org before the step is stopped where the descriptions do not end in time, and hands over nothing', async () => {
    answers.set('Network', 'never');
    const run = await step({ describeMs: 1_500 });
    expect(run.log.failed).toBe(true);
    expect(run.text).toContain(
      '::error::The list and the descriptions of the scratch org did not end within 0 minutes. They were not waited for, so that the org is deleted before the step is stopped.',
    );
    expect(timeless(run.text)).toContain('After N s: the scratch org is deleted.');
    expect(run.handed).toEqual([]);
    // Nothing the reading says after that is printed.
    expect(run.text).not.toContain('objects are described');
  });

  it('hands over nothing where the org was not deleted', async () => {
    const run = await step({ failRemove: true });
    expect(run.log.failed).toBe(true);
    expect(run.text).toContain('::error::The scratch org was not deleted');
    expect(run.handed).toEqual([]);
  });

  it('sends nothing where the definition cannot be read or a secret is missing', async () => {
    const unread = await step({ definition: '{"edition": "Enterprise", "features": "PersonAccounts"}' });
    expect(unread.text).toBe(
      '::error::The definition fixtures/standard-model/scratch-def.json could not be read. Nothing was sent.',
    );
    const missing = await step({ env: { ...environment(), ORGLENS_JWT_DEV_HUB_KEY: '' } });
    expect(missing.log.failed).toBe(true);
    expect(missing.text).toContain('secrets are missing');
    expect(happened).toEqual([]);
    expect(scratch.requests).toEqual([]);
  });

  it('takes the definition of the repository: the edition Enterprise and the five features of Q9, each with its sign', () => {
    const standard = standardDefinition(readFileSync(join(ROOT, DEFINITION_FILE), 'utf8'));
    expect(standard.edition).toBe('Enterprise');
    expect(standard.features).toEqual([
      'Communities',
      'ContactsToMultipleAccounts',
      'MultiCurrency',
      'PersonAccounts',
      'StateAndCountryPicklist',
    ]);
    expect(Object.keys(FEATURE_SIGNS).sort()).toEqual([...standard.features].sort());
    // Nothing but the edition, the features and the settings that turn one of them on, and a name of the repository.
    expect(Object.keys(standard.definition)).toEqual(['orgName', 'edition', 'features', 'settings']);
    expect(standard.definition['settings']).toEqual({ communitiesSettings: { enableNetworksEnabled: true } });
  });
});

describe('the form of the standard model', () => {
  const description = (
    name: string,
    fields: ObjectDescription['fields'],
    children: ObjectDescription['childRelationships'] = [],
  ): ObjectDescription => ({
    name,
    fields,
    childRelationships: children,
  });
  const made = (): StandardModel =>
    standardModel({
      apiVersion: '66.0',
      edition: 'Enterprise',
      features: ['PersonAccounts', 'MultiCurrency'],
      run: 3,
      descriptions: [
        description('Contact', [lookup('AccountId', ['Account'], 'Account'), plain('LastName')]),
        description(
          'Account',
          [plain('Name'), plain('Taper__c'), lookup('ParentId', ['Account'], 'Parent')],
          [{ relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' }],
        ),
      ],
    }).model;

  it('holds the standard objects and fields, sorted, and leaves out every name that holds "__"', () => {
    const { model, left } = standardModel({
      apiVersion: '66.0',
      edition: 'Enterprise',
      features: ['PersonAccounts', 'MultiCurrency', 'PersonAccounts'],
      run: null,
      descriptions: [
        description('Wick__c', [plain('Name')]),
        description(
          'Account',
          [lookup('Hinged__c', ['Wick__c'], 'Hinged__r'), plain('Name'), lookup('MasterId', ['Wick__c'], 'Master')],
          [{ relationshipName: 'Wicks__r', childSObject: 'Wick__c', field: 'Account__c' }],
        ),
      ],
    });
    expect(left).toEqual({ objects: 1, fields: 2, childRelationships: 1 });
    expect(model.features).toEqual(['MultiCurrency', 'PersonAccounts']);
    expect(model.objects).toEqual([description('Account', [plain('Name')])]);
    expect(modelProblems(modelText(model))).toEqual([]);
  });

  it('is found right as the step writes it, and wrong in each way the check knows, without a word of the text', () => {
    const model = made();
    const text = modelText(model);
    expect(modelProblems(text)).toEqual([]);
    const changed = (change: (value: Record<string, unknown>) => void): string[] => {
      const value = JSON.parse(text) as Record<string, unknown>;
      change(value);
      return modelProblems(`${JSON.stringify(value, null, 2)}\n`);
    };
    const set = (entry: Record<string, unknown> | undefined, key: string, to: unknown): void => {
      if (entry !== undefined) entry[key] = to;
    };
    const objects = (value: Record<string, unknown>) => value['objects'] as Record<string, unknown>[];
    const fieldsOf = (value: Record<string, unknown>, i: number) =>
      (objects(value)[i] as { fields: Record<string, unknown>[] }).fields;

    expect(modelProblems('not json')).toEqual(['The text is not JSON.']);
    expect(changed((value) => (value['secret'] = 'Glimmer'))).toEqual([
      'The text is no object with the six keys of a model, in their order.',
    ]);
    expect(changed((value) => (value['form'] = 2))).toEqual(['The form is not 1.']);
    expect(changed((value) => (value['apiVersion'] = 'v66'))).toEqual([
      'The API version does not have the form of one.',
    ]);
    expect(changed((value) => (value['edition'] = 'enterprise; drop'))).toEqual([
      'The edition does not have the form of one.',
    ]);
    expect(changed((value) => (value['features'] = ['PersonAccounts', 'MultiCurrency']))).toEqual([
      'The features are not a sorted list of names of features, each once.',
    ]);
    expect(changed((value) => (value['run'] = 'latest'))).toEqual(['The run is neither null nor the number of a run.']);
    expect(changed((value) => objects(value).reverse())).toEqual(['The objects are not sorted by name, each once.']);
    expect(
      changed((value) => {
        set(objects(value)[0], 'name', 'Wick__c');
      }),
    ).toEqual(['Object 1 has a name that is not one of a standard object.']);
    expect(
      changed((value) => {
        set(objects(value)[0], 'label', 'Glimmer');
      }),
    ).toEqual(['Object 1 is no object with the three keys of a description, in their order.']);
    expect(
      changed((value) => {
        set(fieldsOf(value, 0)[0], 'name', 'Taper__c');
      }),
    ).toEqual(['Object 1, field 1 has a name that is not one of a standard field.']);
    expect(
      changed((value) => {
        set(fieldsOf(value, 0)[1], 'type', 'Glimmer value');
      }),
    ).toEqual(['Object 1, field 2 has a type that is no word of the REST API.']);
    expect(
      changed((value) => {
        set(fieldsOf(value, 1)[0], 'referenceTo', ['Wick__c']);
      }),
    ).toEqual(['Object 2, field 1 does not point at a sorted list of standard objects, each once.']);
    expect(
      changed((value) => {
        set(fieldsOf(value, 1)[0], 'relationshipName', 'Parent__r');
      }),
    ).toEqual(['Object 2, field 1 has a relationship whose name is not one of a standard relationship.']);
    expect(changed((value) => fieldsOf(value, 1).reverse())).toEqual([
      'Object 2 has fields that are not sorted by name, each once.',
    ]);
    expect(
      changed(
        (value) =>
          ((objects(value)[0] as { childRelationships: Record<string, unknown>[] }).childRelationships = [
            { relationshipName: 'Contacts', childSObject: 'Contact', field: 'Glimmer__c' },
          ]),
      ),
    ).toEqual([
      'Object 1, child relationship 1 holds a name that is not one of a standard relationship, object or field.',
    ]);
    // The id of an org, wherever it stands, and a text written in another way.
    expect(
      changed((value) => {
        set(objects(value)[1], 'name', 'Org00Dxx0000000004EAA');
      }),
    ).toEqual(['The text holds something of the form of the id of an org.']);
    expect(modelProblems(JSON.stringify(model))).toEqual([
      'The text is not written as a model is written: JSON with two spaces, and a line end at the end.',
    ]);
    // No problem holds a word of the text.
    for (const word of ['Glimmer', 'Wick', 'Taper', 'v66', 'latest', 'drop']) {
      expect(JSON.stringify(changed((value) => (value['edition'] = `${word} x`)))).not.toContain(word);
    }
  });

  it('takes every type of a field the REST API documents', () => {
    const types = [
      'address',
      'anyType',
      'base64',
      'boolean',
      'combobox',
      'complexvalue',
      'currency',
      'date',
      'datetime',
      'double',
      'email',
      'encryptedstring',
      'id',
      'int',
      'json',
      'location',
      'long',
      'multipicklist',
      'percent',
      'phone',
      'picklist',
      'reference',
      'string',
      'textarea',
      'time',
      'url',
    ];
    const { model } = standardModel({
      apiVersion: '66.0',
      edition: 'Enterprise',
      features: [],
      run: null,
      descriptions: [
        description(
          'Account',
          types.map((type) => plain(`Wick_${type}`, type)),
        ),
      ],
    });
    expect(modelProblems(modelText(model))).toEqual([]);
  });

  it('keeps an object a lookup points at, and a child relationship, once', () => {
    const { model } = standardModel({
      apiVersion: '66.0',
      edition: 'Enterprise',
      features: [],
      run: null,
      descriptions: [
        description(
          'Account',
          [lookup('OwnerId', ['User', 'Group', 'User'], 'Owner')],
          [
            { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
            { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
          ],
        ),
      ],
    });
    expect(model.objects[0]?.fields[0]?.referenceTo).toEqual(['Group', 'User']);
    expect(model.objects[0]?.childRelationships).toHaveLength(1);
    expect(modelProblems(modelText(model))).toEqual([]);
  });

  it('says the sign of each feature of the model', () => {
    const log = publicLog(() => undefined);
    const model = { ...made(), features: ['Odd:2', 'PersonAccounts'] };
    expect(featureLine(log, model)).toEqual({
      line: 'The sign of each feature in the model: Odd: no sign known, PersonAccounts: Account.IsPersonAccount not found.',
      missing: 1,
    });
  });
});

describe('a file a step hands over', { timeout: 60_000 }, () => {
  const tool = fileURLToPath(new URL('./helpers/handing-tool.ts', import.meta.url));
  const start = (file: string, ...args: string[]): Promise<{ stdout: string; stderr: string; code: number | null }> =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, ['--no-warnings', file, ...args], { env: process.env });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      child.on('close', (code) => {
        resolve({ stdout, stderr, code });
      });
    });
  const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
  const written = (text: string): string =>
    `The file the step handed over is written: ${String(Buffer.byteLength(text))} bytes, SHA-256 ${sha(text)}.\n`;

  it('is written by the first process when the tool ended well, with its size and its SHA-256 in the log', async () => {
    const file = join(dirs.next(), 'out', 'model.json');
    expect(await start(tool, file, 'Lamp and wick')).toEqual({
      code: 0,
      stderr: '',
      stdout: `A line before.\nA line after.\n${written('Lamp and wick')}`,
    });
    expect(readFileSync(file, 'utf8')).toBe('Lamp and wick');
    // What the tool writes to the file itself is overwritten by what it handed over.
    expect(await start(tool, file, 'Lamp handed over', 'scribble')).toEqual({
      code: 0,
      stderr: '',
      stdout: `A line before.\nA line after.\n${written('Lamp handed over')}`,
    });
    expect(readFileSync(file, 'utf8')).toBe('Lamp handed over');
  });

  it('is not written where it does not have its form, and the log shows what the check says and nothing of the text', async () => {
    const file = join(dirs.next(), 'model.json');
    expect(await start(tool, file, 'Glimmer of the org')).toEqual({
      code: 1,
      stderr: '',
      stdout:
        'A line before.\n::error::The file the step handed over does not have the form it must have. It is not written.\n' +
        'The text does not begin as it must.\nA line after.\n',
    });
    expect(existsSync(file)).toBe(false);
  });

  it('is not written where the tool failed, handed two, handed none or named none, and nothing is left at its path', async () => {
    const at = (): string => {
      const file = join(dirs.next(), 'model.json');
      // A file from an earlier run is removed before the tool starts.
      writeFileSync(file, 'Lamp of an earlier run');
      return file;
    };
    const failed = at();
    expect(await start(tool, failed, 'Lamp once', 'fail')).toEqual({
      code: 1,
      stderr: '',
      stdout:
        'A line before.\n::error::The tool failed after it handed the text over.\nA line after.\n' +
        'The file the step handed over is not written, as the step failed.\n',
    });
    expect(existsSync(failed)).toBe(false);
    const twice = at();
    expect(await start(tool, twice, 'Lamp once', 'twice')).toEqual({
      code: 1,
      stderr: '',
      stdout:
        'A line before.\n::error::The step handed over a file it may not hand over. It is not written.\nA line after.\n' +
        'The file the step handed over is not written, as the step failed.\n',
    });
    expect(existsSync(twice)).toBe(false);
    const none = at();
    expect(await start(tool, none, 'Lamp', 'none')).toEqual({
      code: 1,
      stderr: '',
      stdout: 'A line before.\nA line after.\n::error::The step handed over no file. Nothing is written.\n',
    });
    expect(existsSync(none)).toBe(false);
    const unasked = join(dirs.next(), 'model.json');
    expect(await start(tool, unasked, 'Lamp unasked', 'unasked')).toEqual({
      code: 1,
      stderr: '',
      stdout:
        'A line before.\n::error::The step handed over a file it may not hand over. It is not written.\nA line after.\n',
    });
    expect(existsSync(unasked)).toBe(false);
  });

  it('is asked of the step "standard" with a path, and nothing is sent or written without one or without secrets', async () => {
    const standard = fileURLToPath(new URL('./live/describe-standard.ts', import.meta.url));
    expect(await start(standard)).toEqual({
      code: 1,
      stderr: '',
      stdout: '::error::The tool takes the file the model is written to. Nothing was sent.\n',
    });
    const file = join(dirs.next(), 'standard-model', 'model.json');
    const run = await start(standard, file);
    expect(run.code).toBe(1);
    expect(run.stderr).toBe('');
    expect(run.stdout.split('\n').slice(0, 2)).toEqual([
      'The definition fixtures/standard-model/scratch-def.json asks for the edition Enterprise and 5 features: Communities, ContactsToMultipleAccounts, MultiCurrency, PersonAccounts, StateAndCountryPicklist.',
      '::error::The Dev Hub was not logged in to: secrets are missing.',
    ]);
    expect(existsSync(file)).toBe(false);
  });
});
