/**
 * What an org defines, for the analysis of a repository that tracks it (decision record 0254): what is read of the files
 * of the org, and how the readers use it for what no file of the repository defines.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnalysisIssue } from '../src/extraction/analysed.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { descriptionsWith, readOrgFiles, type OrgDefinitions } from '../src/extraction/org-definitions.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents, type ResolvedComponent } from '../src/sources/resolve.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { ApexSource, HEAD, key, Source, viaOf, xml, XMLNS } from './helpers/written-source.ts';

let apex: ApexReader;
beforeAll(async () => {
  apex = await loadApexReader();
});

const field = (
  name: string,
  type = 'string',
  referenceTo: readonly string[] = [],
  relationshipName: string | null = null,
): ObjectDescription['fields'][number] => ({ name, type, referenceTo, relationshipName });

/** What an org defines whose files a test writes, with what it said of its objects and the list of them. */
const orgOf = (
  files: Source,
  descriptions: readonly ObjectDescription[] = [],
  listed: readonly string[] = [],
): OrgDefinitions => ({ files: readOrgFiles(files.tree, files.listed), descriptions, listed });

const analyse = (source: Source, org?: OrgDefinitions, standard?: readonly ObjectDescription[]): SourceAnalysis =>
  analyseSource(source.tree, source.listed, { apex, org, ...(standard === undefined ? {} : { standard }) });

/** The references of an analysis that `from` starts, as `target resolution confidence via`, each once, sorted. */
const from = (analysis: SourceAnalysis, type: string, name: string): string[] =>
  [
    ...new Set(
      analysis.components
        .filter((one) => one.key === key(type, name) || one.key.startsWith(`${key(type, name)}#`))
        .flatMap((one) => one.references)
        .map((one) => `${one.to ?? one.toNameRaw} ${one.resolution} ${one.confidence} ${viaOf(one)}`),
    ),
  ].sort();
const codes = (issues: readonly AnalysisIssue[]): string[] =>
  issues.map((issue) => `${issue.severity} ${issue.code}`).sort();

/** The org: a custom metadata type with every kind of field, and two objects with a lookup between them. */
function org(): Source {
  const source = new Source();
  source.object('Rigging__mdt');
  source.field('Rigging__mdt', 'Path__c', '<type>Text</type>');
  source.field('Rigging__mdt', 'Whole__c', '<type>Checkbox</type>');
  source.field(
    'Rigging__mdt',
    'Of__c',
    '<type>MetadataRelationship</type>',
    '<referenceTo>EntityDefinition</referenceTo>',
  );
  source.field(
    'Rigging__mdt',
    'Aim__c',
    '<type>MetadataRelationship</type>',
    '<metadataRelationshipControllingField>Rigging__mdt.Of__c</metadataRelationshipControllingField>',
    '<referenceTo>FieldDefinition</referenceTo>',
  );
  source.object('Kedge__c');
  source.field('Kedge__c', 'Depth__c', '<type>Number</type>');
  source.object('Halyard__c');
  // The name of the field is not that of the object it leads to.
  source.field(
    'Halyard__c',
    'Below__c',
    '<type>Lookup</type>',
    '<referenceTo>Kedge__c</referenceTo>',
    '<relationshipName>Lines</relationshipName>',
  );
  return source;
}

/** A record as the Salesforce CLI writes one, with the type of each value. */
const record = (source: Source, name: string, values: Readonly<Record<string, [string, string]>>): void => {
  source.metadataRecord('Rigging', name, {});
  source.file(
    `customMetadata/Rigging.${name}.md-meta.xml`,
    [
      HEAD,
      `<CustomMetadata xmlns="${XMLNS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">`,
      `    <label>${name}</label>`,
      ...Object.entries(values).map(
        ([of, [type, value]]) =>
          `    <values>\n        <field>${of}</field>\n        <value xsi:type="xsd:${type}">${value}</value>\n    </values>`,
      ),
      '</CustomMetadata>',
      '',
    ].join('\n'),
  );
};

describe('the files of an org', () => {
  it('define its objects and fields, each field with what its file says of it', () => {
    const files = org();
    const read = readOrgFiles(files.tree, files.listed);
    expect([...read.objects].sort()).toEqual(['Halyard__c', 'Kedge__c', 'Rigging__mdt']);
    expect([...read.defined].sort()).toEqual(
      [
        ...['Halyard__c', 'Kedge__c', 'Rigging__mdt'].map((name) => key('CustomObject', name)),
        ...['Halyard__c.Below__c', 'Kedge__c.Depth__c'].map((name) => key('CustomField', name)),
        ...['Aim__c', 'Of__c', 'Path__c', 'Whole__c'].map((name) => key('CustomField', `Rigging__mdt.${name}`)),
      ].sort(),
    );
    expect(read.fields.get(key('CustomField', 'Halyard__c.Below__c'))).toEqual({
      type: 'Lookup',
      referenceTo: ['Kedge__c'],
      relationshipName: 'Lines',
    });
  });

  it('define a field that stands in the file of its object', () => {
    const files = new Source();
    const path = files.object(
      'Kedge__c',
      '<fields>',
      '<fullName>Depth__c</fullName>',
      '<type>Number</type>',
      '</fields>',
    );
    for (const name of ['Depth__c', 'Draft__c']) {
      files.listed.push({
        type: 'CustomField',
        fullName: `Kedge__c.${name}`,
        files: [],
        within: { file: path, element: 'fields', nameElement: 'fullName' },
      });
    }
    const read = readOrgFiles(files.tree, files.listed);
    // The file of the object holds no `Draft__c`.
    expect([...read.fields]).toEqual([[key('CustomField', 'Kedge__c.Depth__c'), { type: 'Number', referenceTo: [] }]]);
    expect(read.defined.size).toBe(2);
  });

  it('name the object of a field also where no file is of the object itself', () => {
    const files = new Source();
    files.field('hull__c', 'Depth__c', '<type>Number</type>');
    files.object('Kedge__c');
    files.field('kedge__C', 'Depth__c', '<type>Number</type>');
    const read = readOrgFiles(files.tree, files.listed);
    // The name of an object is the one of its own file, whatever comes first.
    expect([...read.objects].sort()).toEqual(['Kedge__c', 'hull__c']);
    expect(read.defined.has(key('CustomObject', 'Hull__c'))).toBe(false);
  });

  it('define nothing where they cannot be read, or are no files of a field', () => {
    const files = new Source();
    files.broken.add(files.field('Kedge__c', 'Depth__c', '<type>Number</type>'));
    files.fieldFile('Kedge__c', 'Draft__c', 'no XML');
    files.fieldFile('Kedge__c', 'Trim__c', xml('ValidationRule'));
    // The org holds parts of the object and no file of it.
    files.listed.push({ type: 'CustomObject', fullName: 'Kedge__c', files: [] });
    // A type that says nothing of a name, and a name that cannot have a key.
    files.listed.push({ type: 'ApexClass', fullName: 'Rig', files: [] });
    files.listed.push({ type: 'CustomField', fullName: 'Kedge__c.', files: [] });
    expect(readOrgFiles(files.tree, files.listed)).toEqual({
      objects: ['Kedge__c'],
      defined: new Set(),
      fields: new Map(),
    });
  });
});

describe('a repository without the files of the fields of its custom metadata', () => {
  const repository = (): Source => {
    const source = new Source();
    source.object('Halyard__c');
    source.field('Halyard__c', 'Knot__c', '<type>Text</type>');
    record(source, 'Main', {
      Aim__c: ['string', 'Knot__c'],
      Of__c: ['string', 'Halyard__c'],
      Path__c: ['string', 'Kedge__c.Depth__c'],
      Whole__c: ['boolean', 'true'],
    });
    return source;
  };

  it('does not know what a value names without the org', () => {
    const analysis = analyse(repository());
    expect(codes(analysis.issues)).toEqual(['warning NAME_NOT_READ', 'warning NAME_NOT_READ']);
  });

  it('reads each value as the fields of the org say', () => {
    const analysis = analyse(repository(), orgOf(org()));
    expect(analysis.issues).toEqual([]);
    expect(from(analysis, 'CustomMetadata', 'Rigging.Main')).toEqual([
      // The type of the record and its fields are of the org alone, and the object and the field of the repository.
      `${key('CustomField', 'Halyard__c.Knot__c')} resolved confirmed value`,
      `${key('CustomField', 'Kedge__c.Depth__c')} external probable text`,
      `${key('CustomField', 'Rigging__mdt.Aim__c')} external confirmed listed-field`,
      `${key('CustomField', 'Rigging__mdt.Of__c')} external confirmed listed-field`,
      `${key('CustomField', 'Rigging__mdt.Path__c')} external confirmed listed-field`,
      `${key('CustomField', 'Rigging__mdt.Whole__c')} external confirmed listed-field`,
      `${key('CustomObject', 'Halyard__c')} resolved confirmed value`,
      `${key('CustomObject', 'Rigging__mdt')} external confirmed record-of`,
    ]);
  });

  it('keeps the warning for a field that the org does not define either', () => {
    const source = repository();
    record(source, 'Other', { Tack__c: ['string', 'Halyard__c'] });
    expect(analyse(source, orgOf(org())).issues.map((issue) => [issue.code, issue.details?.['field']])).toEqual([
      ['NAME_NOT_READ', 'Tack__c'],
    ]);
  });

  it('goes by its own file of a field where it has one', () => {
    const source = repository();
    // In the org the field names an object. The next deploy of the repository makes it a text.
    source.field('Rigging__mdt', 'Of__c', '<type>Text</type>');
    source.field('Rigging__mdt', 'Aim__c', '<type>Text</type>');
    const analysis = analyse(source, orgOf(org()));
    expect(analysis.issues).toEqual([]);
    expect(from(analysis, 'CustomMetadata', 'Rigging.Main').filter((one) => / (?:value|text)$/.test(one))).toEqual([
      `${key('CustomField', 'Kedge__c.Depth__c')} external probable text`,
    ]);
  });
});

describe('a repository without the file of a lookup field', () => {
  const code = (...body: string[]): string =>
    ['public class Rig {', '  void go(Halyard__c h) {', ...body, '  }', '}'].join('\n');
  const repository = (...body: string[]): ApexSource => {
    const source = new ApexSource();
    source.apexClass('Rig', code(...body));
    return source;
  };
  const GO = 'Object o = h.Below__r.Depth__c;';

  it('guesses the relationship without the org, and follows it with the org', () => {
    expect(codes(analyse(repository(GO)).issues)).toEqual([
      'warning PATH_NOT_FOLLOWED',
      'warning RELATIONSHIP_GUESSED',
    ]);
    const analysis = analyse(repository(GO), orgOf(org()));
    expect(analysis.issues).toEqual([]);
    expect(from(analysis, 'ApexClass', 'Rig')).toEqual([
      `${key('CustomField', 'Halyard__c.Below__c')} external confirmed field`,
      `${key('CustomField', 'Kedge__c.Depth__c')} external confirmed field`,
      `${key('CustomObject', 'Halyard__c')} external confirmed type`,
    ]);
  });

  it('follows it by what the org said of the object, where the org handed out no file', () => {
    const said: ObjectDescription = {
      name: 'Halyard__c',
      fields: [field('Below__c', 'reference', ['Kedge__c'], 'Below__r')],
      childRelationships: [],
    };
    const analysis = analyse(repository(GO), orgOf(new Source(), [said], ['Halyard__c', 'Kedge__c']));
    expect(codes(analysis.issues)).toEqual([]);
    expect(from(analysis, 'ApexClass', 'Rig')).toContain(
      `${key('CustomField', 'Halyard__c.Below__c')} external confirmed field`,
    );
  });

  it('goes by its own file where the file leads elsewhere than the org', () => {
    const source = repository(GO, 'Object p = h.Below__r.Draft__c;');
    source.object('Hull__c');
    source.field('Hull__c', 'Draft__c', '<type>Number</type>');
    source.field('Halyard__c', 'Below__c', '<type>Lookup</type>', '<referenceTo>Hull__c</referenceTo>');
    const said: ObjectDescription = {
      name: 'Halyard__c',
      fields: [field('Below__c', 'reference', ['Kedge__c'], 'Below__r')],
      childRelationships: [],
    };
    const found = from(analyse(source, orgOf(org(), [said])), 'ApexClass', 'Rig');
    expect(found).toContain(`${key('CustomField', 'Hull__c.Draft__c')} resolved confirmed field`);
    expect(found.filter((one) => one.includes('kedge__c'))).toEqual([]);
  });

  it('takes a child relationship of the org, and its own where it names the relationship otherwise', () => {
    const query = 'List<Kedge__c> all = [SELECT Id, (SELECT Id FROM Lines__r) FROM Kedge__c];';
    const line = `${key('CustomField', 'Halyard__c.Below__c')} external confirmed soql`;
    expect(from(analyse(repository(query), orgOf(org())), 'ApexClass', 'Rig')).toContain(line);
    // The repository renames the relationship: the org still says `Lines`.
    const source = repository(query, 'List<Kedge__c> more = [SELECT Id, (SELECT Id FROM Ropes__r) FROM Kedge__c];');
    source.field(
      'Halyard__c',
      'Below__c',
      '<type>Lookup</type>',
      '<referenceTo>Kedge__c</referenceTo>',
      '<relationshipName>Ropes</relationshipName>',
    );
    const said: ObjectDescription = {
      name: 'Kedge__c',
      fields: [],
      childRelationships: [{ relationshipName: 'Lines__r', childSObject: 'Halyard__c', field: 'Below__c' }],
    };
    const analysis = analyse(source, orgOf(org(), [said]));
    expect(from(analysis, 'ApexClass', 'Rig').filter((one) => one.includes('below__c'))).toEqual([
      `${key('CustomField', 'Halyard__c.Below__c')} resolved confirmed soql`,
    ]);
    // Of `Lines__r` nothing says any more what it is.
    expect(codes(analysis.issues)).toEqual(['warning PATH_NOT_FOLLOWED']);
  });

  it('keeps its own lookup field where the org has a child relationship of the same name', () => {
    const source = (): ApexSource => {
      const made = repository('Object o = h.Kedge__r.Depth__c;', 'o = [SELECT Kedge__r.Depth__c FROM Halyard__c];');
      made.object('Halyard__c');
      made.object('Kedge__c');
      made.field('Halyard__c', 'Kedge__c', '<type>Lookup</type>', '<referenceTo>Kedge__c</referenceTo>');
      made.field('Kedge__c', 'Depth__c', '<type>Number</type>');
      return made;
    };
    // The org holds the relationship the other way round, as before a commit that turned it.
    const files = new Source();
    files.object('Halyard__c');
    files.field(
      'Kedge__c',
      'Halyard__c',
      '<type>Lookup</type>',
      '<referenceTo>Halyard__c</referenceTo>',
      '<relationshipName>Kedge</relationshipName>',
    );
    const said: ObjectDescription = {
      name: 'Halyard__c',
      fields: [],
      childRelationships: [{ relationshipName: 'Kedge__r', childSObject: 'Kedge__c', field: 'Halyard__c' }],
    };
    const without = from(analyse(source()), 'ApexClass', 'Rig');
    expect(without).toContain(`${key('CustomField', 'Halyard__c.Kedge__c')} resolved confirmed soql`);
    for (const one of [orgOf(files), orgOf(new Source(), [said]), orgOf(files, [said])]) {
      const analysis = analyse(source(), one);
      expect(from(analysis, 'ApexClass', 'Rig')).toEqual(without);
      expect(analysis.issues).toEqual([]);
    }
  });
});

describe('a relationship that the org says leads to several objects', () => {
  it('is followed to the object of the short lists as probable at most, as one of the standard model is', () => {
    const source = new ApexSource();
    source.object('Halyard__c');
    source.apexClass('Rig', 'public class Rig { Object go(Halyard__c h) { return h.Owner.Email; } }');
    const said: ObjectDescription = {
      name: 'Halyard__c',
      fields: [field('OwnerId', 'reference', ['Group', 'User'], 'Owner')],
      childRelationships: [],
    };
    const standard: ObjectDescription[] = [
      { name: 'User', fields: [field('Email', 'email')], childRelationships: [] },
      { name: 'Group', fields: [field('Email', 'email')], childRelationships: [] },
    ];
    const email = (analysis: SourceAnalysis): string[] =>
      from(analysis, 'ApexClass', 'Rig').filter((one) => one.includes('.email'));
    // Without the org nothing says that an owner can be a queue.
    expect(email(analyse(source, undefined, standard))).toEqual([
      `${key('CustomField', 'User.Email')} external confirmed field`,
    ]);
    expect(email(analyse(source, orgOf(new Source(), [said]), standard))).toEqual([
      `${key('CustomField', 'User.Email')} external probable field`,
    ]);
  });
});

describe('what the org does not know', () => {
  it('is as it would be without the org', () => {
    const repository = (): ApexSource => {
      const source = new ApexSource();
      source.object('Halyard__c');
      source.apexClass(
        'Rig',
        'public class Rig { void go(Halyard__c h, Account a) { Object o = h.Gaff__c; o = h.Tiller__r.Name; o = a.Cleat__c; o = a.Industry; } }',
      );
      return source;
    };
    const said: ObjectDescription[] = [
      { name: 'Halyard__c', fields: [field('Id', 'id')], childRelationships: [] },
      { name: 'Account', fields: [field('Id', 'id')], childRelationships: [] },
    ];
    const standard: ObjectDescription[] = [
      { name: 'Account', fields: [field('Industry', 'picklist')], childRelationships: [] },
    ];
    const without = analyse(repository(), undefined, standard);
    const withOrg = analyse(repository(), orgOf(org(), said), standard);
    expect(from(withOrg, 'ApexClass', 'Rig')).toEqual(from(without, 'ApexClass', 'Rig'));
    expect(withOrg.issues).toEqual(without.issues);
  });

  it('is, of an object that only the org defines, as it would be of an object of the repository', () => {
    const code = 'public class Rig { void go(Halyard__c h) { Object o = h.Gaff__c; o = h.Nmae; } }';
    const [bare, own] = [new ApexSource(), new ApexSource()];
    for (const source of [bare, own]) source.apexClass('Rig', code);
    own.object('Halyard__c');
    const fields = (analysis: SourceAnalysis): string[] =>
      from(analysis, 'ApexClass', 'Rig').filter((one) => !one.includes('CustomObject'));
    const found = fields(analyse(bare, orgOf(org())));
    expect(found).toEqual(fields(analyse(own)));
    // A name built as one of Salesforce can be one that no file ever defines.
    expect(found).toEqual([
      `${key('CustomField', 'Halyard__c.Nmae')} external probable field`,
      'Gaff__c unresolved probable field',
    ]);
  });
});

describe('what the org said of its objects', () => {
  const name = (one: { name: string }): string => one.name;
  const resolved = (object: string, of: string): { to: null; toType: string; resolution: 'resolved' | 'external' } => ({
    to: null,
    toType: 'CustomField',
    resolution: object === 'Task' || of === 'OwnerId' || of === 'Own__c' ? 'resolved' : 'external',
  });

  it('comes before the model of the standard objects, which fills what the org did not say', () => {
    const together = descriptionsWith(
      [
        {
          name: 'account',
          fields: [field('Industry', 'string'), field('Own__c'), field('OwnerId', 'reference', ['User'], 'Owner')],
          childRelationships: [
            { relationshipName: 'Contacts', childSObject: 'Contact', field: 'OfAccount__c' },
            { relationshipName: 'Mine__r', childSObject: 'Kedge__c', field: 'Own__c' },
          ],
        },
      ],
      [
        {
          name: 'Account',
          fields: [field('Industry', 'picklist'), field('Phone', 'phone')],
          childRelationships: [
            { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
            { relationshipName: 'Cases', childSObject: 'Case', field: 'AccountId' },
          ],
        },
        { name: 'Case', fields: [], childRelationships: [] },
      ],
      { field: resolved },
    );
    expect(together.map(name)).toEqual(['account', 'Case']);
    // A custom field that a file of the repository defines is that of the file. The file of a standard field does not
    // say where it leads, so the word of the org stays.
    expect(together[0]?.fields.map((one) => `${one.name} ${one.type}`)).toEqual([
      'Industry string',
      'OwnerId reference',
      'Phone phone',
    ]);
    expect(together[0]?.childRelationships.map((one) => `${one.relationshipName} ${one.field}`)).toEqual([
      'Contacts OfAccount__c',
      'Cases AccountId',
    ]);
  });
});

describe('a field that the org gives no object it leads to', () => {
  it('is that of the model of the standard objects, where the model knows one', () => {
    const [together] = descriptionsWith(
      [
        {
          name: 'Asset',
          fields: [field('AccountId', 'reference', [], 'Account'), field('Name'), field('Aim__c', 'reference')],
          childRelationships: [],
        },
      ],
      [
        {
          name: 'Asset',
          fields: [field('AccountId', 'reference', ['Account'], 'Account'), field('Name', 'textarea')],
          childRelationships: [],
        },
      ],
      { field: () => ({ to: null, toType: 'CustomField', resolution: 'external' }) },
    );
    expect(together?.fields).toEqual([
      field('AccountId', 'reference', ['Account'], 'Account'),
      field('Name'),
      field('Aim__c', 'reference'),
    ]);
  });
});

describe('a repository that lacks a part of the files of its org', () => {
  it.each([
    ['the files of its fields', ({ type }: ResolvedComponent) => type === 'CustomField'],
    [
      'the files of its objects and fields',
      ({ type }: ResolvedComponent) => type === 'CustomField' || type === 'CustomObject',
    ],
  ])('without %s, finds the references it finds with them, where the org defines them', async (_, lacks) => {
    const { tree } = readFolders(join(FIXTURES_DIR, 'billing-sfdx'), ['force-app']);
    const { components } = await resolveComponents(tree, ['force-app']);
    const rest = components.filter((one) => !lacks(one));
    const kept = new Set(rest.map((one) => key(one.type, one.fullName) as string));
    const found = (analysis: SourceAnalysis): string[] =>
      analysis.components
        .filter((one) => kept.has(one.key.split('#')[0] ?? ''))
        .flatMap((one) =>
          one.references.map(
            (each) => `${one.key} ${each.kind} ${each.to ?? each.toNameRaw} ${each.confidence} ${viaOf(each)}`,
          ),
        )
        .sort();
    const whole = found(analyseSource(tree, components, { apex }));
    const files = readOrgFiles(tree, components);
    const org = { files, descriptions: [], listed: [] };
    expect(found(analyseSource(tree, rest, { apex, org }))).toEqual(whole);
    // Without the org, names are lost or guessed: the test would show nothing if they were not.
    expect(found(analyseSource(tree, rest, { apex }))).not.toEqual(whole);
  });
});
