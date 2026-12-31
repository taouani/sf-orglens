/**
 * The model of the standard objects that the engine ships, and what an analysis makes of it (decision record 0187):
 * the file and its form, which of its objects an analysis is given, and how the readers check a name against it. The
 * tests of the readers use a small model written for the purpose.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseStandardModel, shippedStandardModel, standardObjectsFor } from '../src/api/standard-model.ts';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import { buildApexSchema, describedModel } from '../src/extraction/apex-schema.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { buildModel } from '../src/extraction/model.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { ApexSource, key, Source, viaOf, xml } from './helpers/written-source.ts';
import { modelProblems } from './live/standard-model.ts';

const field = (
  name: string,
  type = 'string',
  referenceTo: readonly string[] = [],
  relationshipName: string | null = null,
): ObjectDescription['fields'][number] => ({ name, type, referenceTo, relationshipName });
const child = (
  relationshipName: string,
  childSObject: string,
  of: string,
): ObjectDescription['childRelationships'][number] => ({
  relationshipName,
  childSObject,
  field: of,
});

/** A small model of standard objects, written for the tests. */
const MODEL: readonly ObjectDescription[] = [
  {
    name: 'Account',
    fields: [
      field('Id', 'id'),
      field('Industry', 'picklist'),
      field('Name'),
      field('OwnerId', 'reference', ['User'], 'Owner'),
      field('ParentId', 'reference', ['Account'], 'Parent'),
      // No short list knows this relationship.
      field('PersonContactId', 'reference', ['Contact'], 'PersonContact'),
    ],
    childRelationships: [
      child('AccountContactRelations', 'AccountContactRelation', 'AccountId'),
      child('Contacts', 'Contact', 'AccountId'),
    ],
  },
  {
    name: 'AccountContactRelation',
    fields: [
      field('AccountId', 'reference', ['Account'], 'Account'),
      field('Id', 'id'),
      field('Roles', 'multipicklist'),
    ],
    childRelationships: [],
  },
  // An object that holds no metadata, which the list of an org holds too: it is no object to an analysis.
  { name: 'AggregateResult', fields: [field('Id', 'id')], childRelationships: [] },
  {
    name: 'ApprovalSubmission',
    fields: [
      field('Id', 'id'),
      field('RelatedRecordId', 'reference', ['User'], 'RelatedRecord'),
      field('SubmittedById', 'reference', ['User'], 'SubmittedBy'),
    ],
    childRelationships: [],
  },
  // The parent of an attachment is of one of several objects, and never an attachment, which the short lists take.
  {
    name: 'Attachment',
    fields: [field('Id', 'id'), field('Name'), field('ParentId', 'reference', ['Account', 'Case'], 'Parent')],
    childRelationships: [],
  },
  {
    name: 'Case',
    fields: [field('Id', 'id'), field('OwnerId', 'reference', ['Group', 'User'], 'Owner'), field('Subject')],
    childRelationships: [],
  },
  {
    name: 'Contact',
    fields: [field('AccountId', 'reference', ['Account'], 'Account'), field('Email', 'email'), field('Id', 'id')],
    childRelationships: [],
  },
  {
    name: 'EmailMessage',
    fields: [field('Id', 'id'), field('ParentId', 'reference', ['Case'], 'Parent'), field('Subject')],
    childRelationships: [],
  },
  // A text of the name of a relationship of the short lists.
  {
    name: 'FlowDefinitionView',
    fields: [field('Id', 'id'), field('LastModifiedBy'), field('LastModifiedDate', 'datetime')],
    childRelationships: [],
  },
  { name: 'Site', fields: [field('Id', 'id'), field('Name')], childRelationships: [] },
  {
    name: 'User',
    fields: [field('Email', 'email'), field('Id', 'id')],
    // Two child relationships of one name, each with another lookup field, as the model that the engine ships holds.
    childRelationships: [
      child('ApprovalSubmissions', 'ApprovalSubmission', 'RelatedRecordId'),
      child('ApprovalSubmissions', 'ApprovalSubmission', 'SubmittedById'),
    ],
  },
];

const code = (...lines: string[]): string => [...lines, ''].join('\n');

/** The references of the code of Apex as `line:column kind target [name] tier resolution`. */
const said = (analysis: SourceAnalysis): string[] =>
  analysis.components
    .filter((one) => one.key.startsWith('ApexClass:') && one.key.includes('#'))
    .flatMap((one) => one.references)
    .filter((one) => one.kind !== 'uses-type')
    .map(
      (one: Reference) =>
        `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} [${one.toNameRaw}] ${one.confidence} ${one.resolution}`,
    );

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

describe('the code of Apex against the model of the standard objects', () => {
  const source = (): ApexSource => {
    const written = new ApexSource();
    written.apexClass(
      'Pewter',
      code(
        'public class Pewter {',
        '    void m(Account acc, EmailMessage msg, Case c) {',
        '        String a = acc.Name;',
        '        String b = acc.Rating;',
        '        String d = msg.Parent.Subject;',
        '        String e = c.Owner.Email;',
        '        for (AccountContactRelation r : acc.AccountContactRelations) { String x = r.Roles; }',
        '        String s = [SELECT Name FROM Site LIMIT 1].Name;',
        '    }',
        '}',
      ),
    );
    return written;
  };

  it('checks a field the model holds, and leaves a name it lacks as it is, in a repository', () => {
    const tree = source();
    const analysis = analyseSource(tree.tree, tree.listed, { apex: reader, standard: MODEL });
    expect(said(analysis)).toEqual([
      // A field the model holds keeps the tier of its syntax.
      '3:24 reads CustomField:account.name [Name] confirmed external',
      // One it lacks is as it would be without the model: `probable`, never `unresolved`.
      '4:24 reads CustomField:account.rating [Rating] probable external',
      // A relationship the model holds with one object leads there: the parent of an email message is a case.
      '5:24 reads CustomField:emailmessage.parentid [Parent] confirmed external',
      '5:31 reads CustomField:case.subject [Subject] confirmed external',
      // A relationship to several objects leads where the short lists say, the owner to a user, and what is read of
      // the record is `probable`: the owner can be a queue.
      '6:22 reads CustomField:case.ownerid [Owner] confirmed external',
      '6:28 reads CustomField:user.email [Email] probable external',
      // A child relationship the model names refers to the lookup field behind it.
      '7:45 references CustomField:accountcontactrelation.accountid [AccountContactRelations] confirmed external',
      '7:85 reads CustomField:accountcontactrelation.roles [Roles] confirmed external',
      '8:28 reads CustomField:site.name [Name] confirmed external',
      // An object only the model knows by a name without a suffix is `probable`, as one only the list of an org knows
      // (decision record 0168): Salesforce has a class of the name too.
      '8:38 reads CustomObject:site [Site] probable external',
      // The records of the query are of the site, so its field is checked here too.
      '8:52 reads CustomField:site.name [Name] confirmed external',
    ]);
    // The model never says that a field is not there.
    expect(analysis.issues.map((one) => one.code)).not.toContain('FIELD_NOT_DESCRIBED');
  });

  it('is what the code gave before where the analysis has no model', () => {
    const tree = source();
    const analysis = analyseSource(tree.tree, tree.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '3:24 reads CustomField:account.name [Name] probable external',
      '4:24 reads CustomField:account.rating [Rating] probable external',
      // No file and no short list knows the email message as an object, so the code reads nothing of it.
      '6:22 reads CustomField:case.ownerid [Owner] probable external',
      '6:28 reads CustomField:user.email [Email] probable external',
      // Nor the child relationship of the account and the object it leads to. A query names its object whatever it
      // is, but its records are of no known object.
      '8:28 reads CustomField:site.name [Name] probable external',
      '8:38 reads CustomObject:site [Site] probable external',
    ]);
  });

  it('comes after the descriptions of the org, which can deny a field', () => {
    const tree = source();
    const descriptions: ObjectDescription[] = [
      { name: 'Account', fields: [field('Id', 'id'), field('Rating', 'picklist')], childRelationships: [] },
    ];
    const analysis = analyseSource(tree.tree, tree.listed, { apex: reader, descriptions, standard: MODEL });
    const lines = said(analysis);
    // The account is described: its description says, and lacks `Name` and the child relationship.
    expect(lines.slice(0, 2)).toEqual([
      '3:24 reads null [Name] probable unresolved',
      '4:24 reads CustomField:account.rating [Rating] confirmed external',
    ]);
    expect(analysis.issues.map((one) => one.code)).toContain('FIELD_NOT_DESCRIBED');
    // The email message is not: the model says.
    expect(lines).toContain('5:31 reads CustomField:case.subject [Subject] confirmed external');
    // The description of the account lacks the child relationship, so it is a name the org does not know, and the
    // model does not give it back. The variable of the loop is declared of the object the model holds.
    expect(lines.filter((line) => line.startsWith('7:'))).toEqual([
      '7:45 reads null [AccountContactRelations] probable unresolved',
      '7:85 reads CustomField:accountcontactrelation.roles [Roles] confirmed external',
    ]);
  });

  /** What the model makes of a class whose method holds `body`. */
  const of = (...body: string[]): SourceAnalysis => {
    const written = new ApexSource();
    written.apexClass('Pewter', code('public class Pewter {', ...body, '}'));
    return analyseSource(written.tree, written.listed, { apex: reader, standard: MODEL });
  };

  it('follows a relationship to several objects only to one the model names, and reads it as probable', () => {
    const analysis = of(
      '    void m(Case c, Attachment att) {',
      '        String e = c.Owner.Email;',
      '        String n = att.Parent.Name;',
      '        String q = [SELECT Owner.Email FROM Case LIMIT 1].Owner.Email;',
      '    }',
    );
    expect(said(analysis)).toEqual([
      '3:22 reads CustomField:case.ownerid [Owner] confirmed external',
      '3:28 reads CustomField:user.email [Email] probable external',
      // The short lists take the attachment for its parent, which the model does not name. Of the objects it names, the
      // field is read on the one the snapshot knows to have it, and the others are said (decision record 0259).
      '4:24 reads CustomField:attachment.parentid [Parent] confirmed external',
      '4:31 reads CustomField:account.name [Name] possible external',
      '5:28 reads CustomField:case.ownerid [Owner] confirmed external',
      '5:34 reads CustomField:user.email [Email] probable external',
      '5:45 reads CustomObject:case [Case] confirmed external',
      '5:59 reads CustomField:case.ownerid [Owner] confirmed external',
      '5:65 reads CustomField:user.email [Email] probable external',
    ]);
    expect(analysis.issues.map((one) => one.code)).toEqual(['PATH_NOT_FOLLOWED']);
  });

  it('takes a relationship the model holds that no short list knows, also where nothing follows it', () => {
    const analysis = of('    void m(Account acc) {', '        Contact pc = acc.PersonContact;', '    }');
    expect(said(analysis)).toEqual([
      '3:26 reads CustomField:account.personcontactid [PersonContact] confirmed external',
    ]);
  });

  it('takes a name the model holds as a field and not as a relationship for a field, whatever the short lists say', () => {
    const analysis = of(
      '    void m(FlowDefinitionView v) {',
      '        String who = v.LastModifiedBy;',
      '        SObject one = v.CreatedBy;',
      '    }',
    );
    expect(said(analysis)).toEqual([
      '3:24 reads CustomField:flowdefinitionview.lastmodifiedby [LastModifiedBy] confirmed external',
      // A name the model holds neither as a field nor as a relationship is what the short lists say: the lookup.
      '4:25 reads CustomField:flowdefinitionview.createdbyid [CreatedBy] probable external',
    ]);
    // A description of the org comes first: where it names the relationship, the name is the relationship.
    const written = new ApexSource();
    written.apexClass(
      'Pewter',
      code(
        'public class Pewter {',
        '    void m(FlowDefinitionView v) {',
        '        SObject who = v.LastModifiedBy;',
        '    }',
        '}',
      ),
    );
    const descriptions: ObjectDescription[] = [
      {
        name: 'FlowDefinitionView',
        fields: [field('Id', 'id'), field('LastModifiedById', 'reference', ['User'], 'LastModifiedBy')],
        childRelationships: [],
      },
    ];
    const described = analyseSource(written.tree, written.listed, { apex: reader, descriptions, standard: MODEL });
    expect(said(described)).toEqual([
      '3:25 reads CustomField:flowdefinitionview.lastmodifiedbyid [LastModifiedBy] confirmed external',
    ]);
  });

  it('checks no field behind a child relationship the model names twice, each with another field', () => {
    const analysis = of(
      '    void m(User u) {',
      '        for (ApprovalSubmission s : u.ApprovalSubmissions) { Id i = s.SubmittedById; }',
      '    }',
    );
    expect(said(analysis)).toEqual([
      '3:39 references CustomField:approvalsubmission.submittedbyid [ApprovalSubmissions] probable external',
      '3:71 reads CustomField:approvalsubmission.submittedbyid [SubmittedById] confirmed external',
    ]);
  });
});

describe('the other readers against the model of the standard objects', () => {
  /** A formula of an email message that reads a field of its parent. */
  const withFormula = (): Source => {
    const written = new Source();
    written.object('EmailMessage');
    written.field('EmailMessage', 'Probe__c', '<formula>Parent.Subject</formula>', '<type>Text</type>');
    return written;
  };
  const formulaSaid = async (descriptions?: readonly ObjectDescription[]): Promise<string[]> => {
    const written = withFormula();
    const analysis = analyseSource(written.tree, (await resolveComponents(written.tree, [''])).components, {
      standard: MODEL,
      ...(descriptions === undefined ? {} : { descriptions }),
    });
    return analysis.components
      .filter((one) => one.key === key('CustomField', 'EmailMessage.Probe__c'))
      .flatMap((one) => one.references)
      .map((one) => `${one.toNameRaw} ${String(one.to)}`);
  };

  it('walk a relationship the model holds with one object to that object', async () => {
    expect(await formulaSaid()).toEqual([
      'Parent CustomField:emailmessage.parentid',
      'Subject CustomField:case.subject',
    ]);
  });

  it('walk it where the description of the org says, before the model', async () => {
    const descriptions: ObjectDescription[] = [
      {
        name: 'EmailMessage',
        fields: [field('Id', 'id'), field('ParentId', 'reference', ['Account'], 'Parent')],
        childRelationships: [],
      },
    ];
    expect(await formulaSaid(descriptions)).toEqual([
      'Parent CustomField:emailmessage.parentid',
      'Subject CustomField:account.subject',
    ]);
  });

  it('join a child relationship the model names, as a report type does', async () => {
    const written = new Source();
    written.file(
      'reportTypes/Bramble.reportType-meta.xml',
      xml(
        'ReportType',
        '<baseObject>Account</baseObject>',
        '<join>',
        '    <outerJoin>false</outerJoin>',
        '    <relationship>AccountContactRelations</relationship>',
        '</join>',
        '<label>Bramble</label>',
      ),
    );
    const joined = async (standard?: readonly ObjectDescription[]): Promise<string[]> => {
      const analysis = analyseSource(
        written.tree,
        (await resolveComponents(written.tree, [''])).components,
        standard === undefined ? {} : { standard },
      );
      return analysis.components
        .filter((one) => one.key === key('ReportType', 'Bramble'))
        .flatMap((one) => one.references)
        .map((one) => `${one.toNameRaw} ${String(one.to)} ${viaOf(one)}`);
    };
    expect(await joined(MODEL)).toContain('AccountContactRelations CustomField:accountcontactrelation.accountid join');
    // Without the model the short lists do not know it.
    expect(await joined()).not.toContain('AccountContactRelations CustomField:accountcontactrelation.accountid join');
  });

  it('take a field the model holds for one the object has, and never say that one is not there', () => {
    const files = buildModel({
      defined: new Set(),
      objects: [],
      namedObjects: [],
      fields: new Map(),
      listed: MODEL.map((one) => one.name),
    });
    const described: ObjectDescription[] = [{ name: 'Case', fields: [field('Id', 'id')], childRelationships: [] }];
    const model = describedModel(files, buildApexSchema(files, described, undefined, MODEL));
    expect(model.fieldOn('Contact', 'Email').is).toBe('defined');
    expect(model.fieldOn('Contact', 'Department').is).toBe('unknown');
    // The org described the case, without the field: the org says it is not there, not the model.
    expect(model.fieldOn('Case', 'Subject').is).toBe('absent');
    // An object that holds no metadata is no object, also where the model holds it.
    expect(model.isObject('AggregateResult')).toBe(false);
  });
});

describe('the objects of the model that an analysis is given', () => {
  const names = (objects: readonly ObjectDescription[]): string[] => objects.map((one) => one.name);

  it('are every one for a snapshot of a repository, but those that hold no metadata', () => {
    expect(names(standardObjectsFor({ objects: MODEL }, undefined))).toEqual(
      names(MODEL).filter((name) => name !== 'AggregateResult'),
    );
  });

  it('are, for a snapshot of an org, none it described or was asked to describe, and none its list lacks', () => {
    const org = {
      described: [{ name: 'account', fields: [], childRelationships: [] }],
      withFiles: ['Account', 'Case'],
      listed: ['Account', 'Case', 'Contact', 'EmailMessage', 'User'],
    };
    expect(names(standardObjectsFor({ objects: MODEL }, org))).toEqual(['Contact', 'EmailMessage', 'User']);
    // Where the org gave no list, every one it was not asked about.
    expect(names(standardObjectsFor({ objects: MODEL }, { ...org, listed: undefined }))).toEqual([
      'AccountContactRelation',
      'ApprovalSubmission',
      'Attachment',
      'Contact',
      'EmailMessage',
      'FlowDefinitionView',
      'Site',
      'User',
    ]);
  });
});

describe('the lookup field behind a child relationship of the model', () => {
  it('is checked only where the analysis is given the child object', () => {
    const files = buildModel({
      defined: new Set(),
      objects: [],
      namedObjects: [],
      fields: new Map(),
      listed: MODEL.map((one) => one.name),
    });
    // The org was asked to describe the contact and gave nothing: the model does not hold it for the analysis.
    const given = standardObjectsFor({ objects: MODEL }, { described: [], withFiles: ['Contact'], listed: undefined });
    const schema = buildApexSchema(files, [], undefined, given);
    expect(schema.child('Account', 'Contacts')).toMatchObject({ object: 'Contact', field: { checked: false } });
    expect(schema.child('Account', 'AccountContactRelations')).toMatchObject({
      object: 'AccountContactRelation',
      field: { checked: true },
    });
  });
});

describe('the file of the model', () => {
  const FILE = new URL('../standard/model.json', import.meta.url);

  it('is the file run 74 of "Live org" wrote, with the form the step checks', () => {
    const text = readFileSync(FILE, 'utf8');
    // The SHA-256 the log of the run printed. A new model is the file of a new run, with its SHA-256.
    expect(createHash('sha256').update(readFileSync(FILE)).digest('hex')).toBe(
      '9d78321e5f3f9e2477069a3d08ef3016181d3c85887356142c694e7d5cd2bbda',
    );
    expect(modelProblems(text)).toEqual([]);
    const model = shippedStandardModel();
    expect({ ...model, objects: model.objects.length }).toEqual({
      apiVersion: '68.0',
      edition: 'Enterprise',
      features: [
        'Communities',
        'ContactsToMultipleAccounts',
        'MultiCurrency',
        'PersonAccounts',
        'StateAndCountryPicklist',
      ],
      run: 74,
      objects: 886,
    });
    expect(model.objects.reduce((sum, one) => sum + one.fields.length, 0)).toBe(16228);
    expect(model.objects.reduce((sum, one) => sum + one.childRelationships.length, 0)).toBe(2104);
  });

  it('is refused where its form is not the one this version reads', () => {
    const refused = (text: string): string => {
      try {
        parseStandardModel(text);
        return 'read';
      } catch (error) {
        return (error as Error).message.replace(/^.*cannot be read\. /, '');
      }
    };
    const good = { form: 1, apiVersion: '68.0', edition: 'Enterprise', features: [], run: null, objects: [] };
    expect(refused(JSON.stringify(good))).toBe('read');
    expect(refused('{')).toBe('It is not JSON.');
    expect(refused('[]')).toBe('It is no JSON object.');
    expect(refused(JSON.stringify({ ...good, form: 2 }))).toBe('Its form is not 1.');
    expect(refused(JSON.stringify({ ...good, run: 'one' }))).toBe('Its run is no whole number.');
    expect(
      refused(JSON.stringify({ ...good, objects: [{ name: 'Account', fields: [{}], childRelationships: [] }] })),
    ).toBe('The value "name" of field 1 of object 1 is no text.');
  });
});
