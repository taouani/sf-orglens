/**
 * The names a report type writes in forms of its own (decision record 0251): a join that is an object with its lookup
 * field, the activities, a join that is the name of an object, a lookup field with the object it leads to, and the
 * columns of the campaign history of a person. What a report type writes as a query does is in
 * `extraction-templates-and-actions.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { shippedStandardModel, standardObjectsFor } from '../src/api/standard-model.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { key, Source, told, xml } from './helpers/written-source.ts';

const FILE = 'reportTypes/Billing.reportType-meta.xml';
const REPORT_TYPE = key('ReportType', 'Billing');

/** A source with a report type on `base` that joins `joins`, each to the one before, with a column for each pair. */
const reportType = (
  base: string,
  joins: readonly string[],
  columns: readonly (readonly [string, string])[],
  change: (source: Source) => void = () => undefined,
): Source => {
  const source = new Source();
  change(source);
  const nested = joins.reduceRight<string[]>(
    (inner, name) => ['<join>', ...inner, `<relationship>${name}</relationship>`, '</join>'],
    [],
  );
  const listed = columns.flatMap(([table, field]) => [
    `<columns><field>${field}</field><table>${table}</table></columns>`,
  ]);
  source.file(
    FILE,
    xml('ReportType', `<baseObject>${base}</baseObject>`, ...nested, '<sections>', ...listed, '</sections>'),
  );
  return source;
};

/** What the snapshot knows beside its files: descriptions of an org, the objects it lists, or the shipped model. */
interface Known {
  readonly descriptions?: readonly ObjectDescription[];
  readonly objects?: readonly string[];
}
const STANDARD = standardObjectsFor(shippedStandardModel(), undefined);
const analysed = async (source: Source, known: Known = {}): Promise<SourceAnalysis> =>
  analyseSource(source.tree, (await resolveComponents(source.tree, [''])).components, {
    ...known,
    ...(known.descriptions === undefined && known.objects === undefined ? { standard: STANDARD } : {}),
  });

/** What the report type refers to, without its place, and the tier where it is not confirmed. */
const refers = (analysis: SourceAnalysis): string[] =>
  (analysis.components.find((one) => one.key === REPORT_TYPE)?.references ?? []).map(
    ({ kind, to, toNameRaw, resolution, confidence }) =>
      [kind, to ?? '-', `[${toNameRaw}]`, resolution, ...(confidence === 'confirmed' ? [] : [confidence])].join(' '),
  );
const warnings = (analysis: SourceAnalysis): string[] =>
  analysis.issues.map((issue) => `${issue.code} ${issue.message.replace(`${FILE}, line `, '')}`);

/** A description of an object with these fields, a lookup as `Name>Object`. */
const described = (
  name: string,
  fields: readonly string[],
  children: readonly (readonly [string, string, string])[] = [],
): ObjectDescription => ({
  name,
  fields: fields.map((field) => {
    const [own = field, to] = field.split('>');
    return {
      name: own,
      type: to === undefined ? 'string' : 'reference',
      referenceTo: to === undefined ? [] : [to],
      relationshipName: to === undefined ? null : own.replace(/Id$/, '').replace(/__c$/, '__r'),
    };
  }),
  childRelationships: children.map(([relationshipName, childSObject, field]) => ({
    relationshipName,
    childSObject,
    field,
  })),
});

describe('a join of a report type', () => {
  it('that is an object with its lookup field leads to that object', async () => {
    const source = reportType(
      'User',
      ['Case$OwnerId', 'Excursions__r'],
      [
        ['User.Case$OwnerId', 'Subject'],
        ['User.Case$OwnerId', 'Level__c'],
        ['User.Case$OwnerId', 'Account.Name'],
        ['User.Case$OwnerId.Excursions__r', 'Day__c'],
      ],
      (files) => {
        files.field('Case', 'Level__c', '<type>Text</type>');
        files.object('Excursion__c', '<label>Excursion</label>');
        files.field('Excursion__c', 'Day__c', '<type>Date</type>');
        files.field(
          'Excursion__c',
          'Case_File__c',
          '<type>Lookup</type>',
          '<referenceTo>Case</referenceTo>',
          '<relationshipName>Excursions</relationshipName>',
        );
      },
    );
    const analysis = await analysed(source);
    expect(refers(analysis)).toEqual([
      'references CustomObject:user [User] external',
      'references CustomField:case.ownerid [Case$OwnerId] external',
      'references CustomField:excursion__c.case_file__c [Excursions__r] resolved',
      'references CustomField:case.subject [Subject] external',
      'references CustomField:case.level__c [Level__c] resolved',
      'reads CustomField:case.accountid [Account] external',
      'references CustomField:account.name [Name] external',
      'references CustomField:excursion__c.day__c [Day__c] resolved',
    ]);
    expect(warnings(analysis)).toEqual([]);
    // The place is that of the whole name.
    expect(told(analysis, REPORT_TYPE)[1]).toBe(
      '8:19 references CustomField:case.ownerid [Case$OwnerId] external join',
    );
  });

  it('that is a custom object with its lookup field refers to that field, also where nothing defines it', async () => {
    const excursions = (files: Source): void => {
      files.object('Excursion__c', '<label>Excursion</label>');
      files.field('Excursion__c', 'Guide__c', '<type>Lookup</type>', '<referenceTo>User</referenceTo>');
    };
    const found = await analysed(
      reportType('User', ['Excursion__c$Guide__c'], [['User.Excursion__c$Guide__c', 'Guide__c']], excursions),
    );
    expect(refers(found).slice(1)).toEqual([
      'references CustomField:excursion__c.guide__c [Excursion__c$Guide__c] resolved',
      'references CustomField:excursion__c.guide__c [Guide__c] resolved',
    ]);
    const lost = await analysed(reportType('User', ['Excursion__c$Leader__c'], [], excursions));
    expect(refers(lost).slice(1)).toEqual(['references - [Excursion__c$Leader__c] unresolved']);
    expect(warnings(lost)).toEqual([]);
  });

  it('is not read where a dollar sign stands anywhere else', async () => {
    const analysis = await analysed(
      reportType(
        'User',
        ['Case$'],
        [
          ['User.$OwnerId', 'Subject'],
          ['User.Case$OwnerId$Id', 'Subject'],
          ['User', 'Case$OwnerId'],
        ],
      ),
    );
    expect(refers(analysis)).toEqual(['references CustomObject:user [User] external']);
    expect(warnings(analysis)).toEqual([
      'NAME_NOT_READ 5: the element "relationship" holds "Case$", which is not read as a name.',
      'NAME_NOT_READ 8: the element "table" holds "User.$OwnerId", which is not read as a name.',
      'NAME_NOT_READ 9: the element "table" holds "User.Case$OwnerId$Id", which is not read as a name.',
      'NAME_NOT_READ 10: the element "field" holds "Case$OwnerId", which is not read as a name.',
    ]);
  });

  it('that joins the activities or the posts of an object leads to them', async () => {
    const activities = await analysed(
      reportType(
        'Account',
        ['Activities'],
        [
          ['Account.Activities', 'Subject'],
          ['Account.Activities', 'Mood__c'],
        ],
        (files) => {
          files.field('Activity', 'Mood__c', '<type>Text</type>');
        },
      ),
    );
    // Which lookup field is behind it is not said: a task and an event have several.
    expect(refers(activities)).toEqual([
      'references CustomObject:account [Account] external',
      'references CustomObject:activity [Activities] external',
      'references CustomField:activity.subject [Subject] external',
      'references CustomField:activity.mood__c [Mood__c] resolved',
    ]);
    const posts = await analysed(reportType('Account', ['FeedItems'], [['Account.FeedItems', 'Body']]));
    expect(refers(posts).slice(1)).toEqual([
      'references CustomField:feeditem.parentid [FeedItems] external',
      'references CustomField:feeditem.body [Body] external',
    ]);
    expect([...warnings(activities), ...warnings(posts)]).toEqual([]);
  });

  it('that is the name of an object leads to it, as probable, and so does everything behind it', async () => {
    const lines = ['Quote', ['QuoteHistory', 'Case$OwnerId']] as const;
    const columns = [
      ['Quote.QuoteHistory', 'Field'],
      ['Quote.QuoteHistory.Case$OwnerId', 'Subject'],
    ] as const;
    const known = await analysed(reportType(...lines, columns), { objects: ['Quote', 'QuoteHistory', 'Case'] });
    expect(refers(known)).toEqual([
      'references CustomObject:quote [Quote] external',
      'references CustomObject:quotehistory [QuoteHistory] external probable',
      'references CustomField:case.ownerid [Case$OwnerId] external probable',
      'references CustomField:quotehistory.field [Field] external probable',
      'references CustomField:case.subject [Subject] external probable',
    ]);
    expect(warnings(known)).toEqual([]);

    // Where nothing says that there is such an object, it is not known where the join leads.
    const unknown = await analysed(reportType(...lines, columns), { objects: ['Quote', 'Case'] });
    expect(refers(unknown)).toEqual(['references CustomObject:quote [Quote] external']);
    expect(warnings(unknown)).toEqual([
      'PATH_NOT_FOLLOWED 8: it is not known which object the child relationship "QuoteHistory" of "Quote" leads to, so it was not followed.',
      'PATH_NOT_FOLLOWED 11: nothing says which object "Field" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED 12: nothing says which object "Subject" is a field of, so it was not followed.',
    ]);
  });

  it('that is the name of an object of articles leads to it, and one of a custom object does not', async () => {
    const custom = (files: Source): void => {
      files.object('Knowledge__kav', '<label>Knowledge</label>');
      files.object('Excursion__c', '<label>Excursion</label>');
    };
    const articles = await analysed(reportType('Case', ['Knowledge__kav'], [['Case.Knowledge__kav', 'Title']], custom));
    expect(refers(articles).slice(1)).toEqual([
      'references CustomObject:knowledge__kav [Knowledge__kav] resolved probable',
      'references CustomField:knowledge__kav.title [Title] external probable',
    ]);
    // An object of articles that only a lookup field names is not one the snapshot knows.
    const named = await analysed(
      reportType('Case', ['Knowledge__kav'], [], (files) => {
        files.field('Case', 'Article__c', '<type>Lookup</type>', '<referenceTo>Knowledge__kav</referenceTo>');
      }),
    );
    expect(refers(named)).toEqual(['references CustomObject:case [Case] external']);
    expect(warnings(named)).toEqual([
      'PATH_NOT_FOLLOWED 5: it is not known which object the child relationship "Knowledge__kav" of "Case" leads to, so it was not followed.',
    ]);
    // The relationship of a custom lookup field ends with `__r`.
    const excursions = await analysed(reportType('Case', ['Excursion__c'], [], custom));
    expect(warnings(excursions)).toEqual([
      'PATH_NOT_FOLLOWED 5: it is not known which object the child relationship "Excursion__c" of "Case" leads to, so it was not followed.',
    ]);
  });

  it('is the child relationship of its name where the object has one', async () => {
    const analysis = await analysed(
      reportType('Account', ['Activities', 'QuoteHistory'], [['Account.Activities.QuoteHistory', 'Name']]),
      {
        descriptions: [
          described('Account', ['Name'], [['Activities', 'Excursion__c', 'Account__c']]),
          described('Excursion__c', ['Account__c>Account'], [['QuoteHistory', 'Pledge__c', 'Excursion__c']]),
          described('Pledge__c', ['Name', 'Excursion__c>Excursion__c']),
        ],
        objects: ['Account', 'Pledge__c', 'QuoteHistory', 'Excursion__c'],
      },
    );
    expect(refers(analysis).slice(1)).toEqual([
      'references CustomField:excursion__c.account__c [Activities] external',
      'references CustomField:pledge__c.excursion__c [QuoteHistory] external',
      'references CustomField:pledge__c.name [Name] external',
    ]);
  });
});

describe('a column of a report type', () => {
  it('that names a lookup field with an object is read on that object', async () => {
    const columns = [
      ['AgentWork', 'WorkItem-Case'],
      ['AgentWork', 'WorkItem-Case.Subject'],
      ['AgentWork', 'WorkItem-Case.Owner.Department'],
      ['AgentWork', 'WorkItem-Robot.Name'],
      ['AgentWork', 'WorkItem-Robot'],
    ] as const;
    const analysis = await analysed(reportType('AgentWork', [], columns), { objects: ['AgentWork', 'Case'] });
    expect(refers(analysis).slice(1)).toEqual([
      'references CustomField:agentwork.workitemid [WorkItem] external',
      'reads CustomField:agentwork.workitemid [WorkItem] external',
      'references CustomField:case.subject [Subject] external probable',
      'reads CustomField:agentwork.workitemid [WorkItem] external',
      'reads CustomField:case.ownerid [Owner] external probable',
      'references CustomField:user.department [Department] external probable',
      // The lookup field is read. No object of this name is known, so what stands after it is not followed.
      'reads CustomField:agentwork.workitemid [WorkItem] external',
      'references CustomField:agentwork.workitemid [WorkItem] external',
    ]);
    expect(warnings(analysis)).toEqual([
      'PATH_NOT_FOLLOWED 8: it is not known which object "WorkItem" leads to, so "Name" after it was not followed.',
    ]);
  });

  it('is not found behind a lookup field with a custom object that nothing defines, as everywhere', async () => {
    const analysis = await analysed(
      reportType('Task', [], [['Task', 'Account.What-Robot__c.Name']], (files) => {
        files.object('Excursion__c', '<label>Excursion</label>');
      }),
    );
    expect(refers(analysis).slice(1)).toEqual([
      'reads CustomField:task.accountid [Account] external',
      'reads CustomField:account.whatid [What] external',
      'references - [Name] unresolved probable',
    ]);
  });

  it('that names a lookup field by a relationship only its object is known to have is that field', async () => {
    const analysis = await analysed(
      reportType(
        'Campaign',
        [],
        [
          ['Campaign', 'CampaignMemberRecordType'],
          ['Campaign', 'Robot'],
        ],
      ),
    );
    expect(refers(analysis).slice(1)).toEqual([
      'references CustomField:campaign.campaignmemberrecordtypeid [CampaignMemberRecordType] external',
      'references CustomField:campaign.robot [Robot] external',
    ]);
  });
});

describe('the campaign history of a person', () => {
  const HISTORY = 'Account.Contacts.CampaignMembers';
  const fields = (files: Source): void => {
    files.field('Campaign', 'Budget_Code__c', '<type>Text</type>');
    files.field('CampaignMember', 'Seat__c', '<type>Text</type>');
    files.field('Campaign', 'Climate__c', '<type>Text</type>');
    files.field('CampaignMember', 'Climate__c', '<type>Text</type>');
  };
  const history = (...names: string[]): Source =>
    reportType(
      'Account',
      ['Contacts', 'CampaignMembers'],
      names.map((name) => [HISTORY, name]),
      fields,
    );
  const PEOPLE = [
    described('Account', ['Name'], [['Contacts', 'Contact', 'AccountId']]),
    described('Contact', ['Name'], [['CampaignMembers', 'CampaignMember', 'ContactId']]),
    described(
      'Campaign',
      ['Name', 'Status', 'BudgetedCost', 'OwnerId>User', 'CreatedById>User', 'Budget_Code__c', 'Climate__c'],
      [['CampaignMembers', 'CampaignMember', 'CampaignId']],
    ),
    described('CampaignMember', [
      'ContactId>Contact',
      'CampaignId>Campaign',
      'Name',
      'Status',
      'HasResponded',
      'CreatedById>User',
      'Seat__c',
      'Climate__c',
    ]),
    described('User', ['Department']),
  ];

  it('lists fields of the campaign and of the campaign member, each on the one that has it', async () => {
    const analysis = await analysed(
      history('BudgetedCost', 'HasResponded', 'Budget_Code__c', 'Seat__c', 'Owner', 'Owner.Department', 'Id'),
      { descriptions: PEOPLE },
    );
    expect(refers(analysis).slice(1)).toEqual([
      'references CustomField:contact.accountid [Contacts] external',
      'references CustomField:campaignmember.contactid [CampaignMembers] external',
      'references CustomField:campaign.budgetedcost [BudgetedCost] external',
      'references CustomField:campaignmember.hasresponded [HasResponded] external',
      'references CustomField:campaign.budget_code__c [Budget_Code__c] resolved',
      'references CustomField:campaignmember.seat__c [Seat__c] resolved',
      'references CustomField:campaign.ownerid [Owner] external',
      'reads CustomField:campaign.ownerid [Owner] external',
      'references CustomField:user.department [Department] external',
    ]);
    expect(warnings(analysis)).toEqual([]);
  });

  it('names both where both have the field, and what stands behind them once', async () => {
    const analysis = await analysed(history('Status', 'Climate__c', 'CreatedBy.Department', 'CreatedBy.Robot.Name'), {
      descriptions: PEOPLE,
    });
    expect(refers(analysis).slice(3)).toEqual([
      'references CustomField:campaignmember.status [Status] external possible',
      'references CustomField:campaign.status [Status] external possible',
      'references CustomField:campaignmember.climate__c [Climate__c] resolved possible',
      'references CustomField:campaign.climate__c [Climate__c] resolved possible',
      'reads CustomField:campaignmember.createdbyid [CreatedBy] external possible',
      'references CustomField:user.department [Department] external possible',
      'reads CustomField:campaign.createdbyid [CreatedBy] external possible',
      'reads CustomField:campaignmember.createdbyid [CreatedBy] external possible',
      'reads CustomField:user.robotid [Robot] external possible',
      'reads CustomField:campaign.createdbyid [CreatedBy] external possible',
    ]);
    expect(warnings(analysis)).toEqual([
      'PATH_NOT_FOLLOWED 14: it is not known which object "Robot" leads to, so "Name" after it was not followed.',
    ]);
  });

  it('says where neither is known to have a field, and finds no custom field that neither has', async () => {
    const analysis = await analysed(history('Robot', 'Robot.Name', 'Lost__c'), { descriptions: PEOPLE });
    expect(refers(analysis).slice(3)).toEqual(['references - [Lost__c] unresolved']);
    expect(warnings(analysis)).toEqual([
      'PATH_NOT_FOLLOWED 11: nothing says which object "Robot" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED 12: nothing says which object "Robot.Name" is a field of, so it was not followed.',
    ]);
  });

  it('is probable in a repository where the shipped model has a field of only one of them', async () => {
    const analysis = await analysed(
      history('BudgetedCost', 'Status', 'Budget_Code__c', 'ns__Code__c', 'ns__Lead__c.Name'),
    );
    expect(refers(analysis).slice(3)).toEqual([
      'references CustomField:campaign.budgetedcost [BudgetedCost] external probable',
      'references CustomField:campaignmember.status [Status] external possible',
      'references CustomField:campaign.status [Status] external possible',
      'references CustomField:campaign.budget_code__c [Budget_Code__c] resolved',
      // A field of a package that nothing defines can be on either.
      'references CustomField:campaignmember.ns__code__c [ns__Code__c] external possible',
      'references CustomField:campaign.ns__code__c [ns__Code__c] external possible',
      'reads CustomField:campaignmember.ns__lead__c [ns__Lead__c] external possible',
      'reads CustomField:campaign.ns__lead__c [ns__Lead__c] external possible',
    ]);
    expect(warnings(analysis)).toEqual([
      'PATH_NOT_FOLLOWED 15: it is not known which object "ns__Lead__c" leads to, so "Name" after it was not followed.',
    ]);
  });

  it('is probable on the object whose file holds a field of a package, and possible on both where none does', async () => {
    const names = ['ns__Code__c', 'ns__Gone__c', 'ns__Look__c.Name'];
    const withFile = (object: string): Source =>
      reportType(
        'Account',
        ['Contacts', 'CampaignMembers'],
        names.map((name) => [HISTORY, name]),
        (files) => {
          files.field(object, 'ns__Code__c', '<type>Text</type>');
        },
      );
    const either = [
      'references CustomField:campaignmember.ns__gone__c [ns__Gone__c] external possible',
      'references CustomField:campaign.ns__gone__c [ns__Gone__c] external possible',
      'reads CustomField:campaignmember.ns__look__c [ns__Look__c] external possible',
      'reads CustomField:campaign.ns__look__c [ns__Look__c] external possible',
    ];
    for (const object of ['Campaign', 'CampaignMember']) {
      const code = `references CustomField:${object.toLowerCase()}.ns__code__c [ns__Code__c] resolved`;
      expect(refers(await analysed(withFile(object))).slice(3)).toEqual([`${code} probable`, ...either]);
      // A description lacks what the user may not see, so a field that neither of two descriptions has is on either.
      const described = await analysed(withFile(object), { descriptions: PEOPLE });
      expect(refers(described).slice(3)).toEqual([code, ...either]);
      const oneOfThem = PEOPLE.filter((one) => one.name !== 'Campaign');
      const half = await analysed(withFile('CampaignMember'), { descriptions: oneOfThem });
      expect(refers(half).slice(4)).toEqual(either);
    }
  });

  it('can be of a record type of either, which the shipped model does not hold', async () => {
    const analysis = await analysed(history('RecordType', 'RecordType.Name'));
    expect(refers(analysis).slice(3)).toEqual([
      'references CustomField:campaignmember.recordtypeid [RecordType] external possible',
      'references CustomField:campaign.recordtypeid [RecordType] external possible',
      'reads CustomField:campaignmember.recordtypeid [RecordType] external possible',
      'references CustomField:recordtype.name [Name] external possible',
      'reads CustomField:campaign.recordtypeid [RecordType] external possible',
    ]);
    expect(warnings(analysis)).toEqual([]);
  });

  it('is that of an account too, where the org lets one be a member, and of a person account', async () => {
    const member = described('CampaignMember', ['AccountId>Account', 'CampaignId>Campaign', 'HasResponded']);
    const descriptions = [
      described('Account', ['Name'], [['CampaignMembers', 'CampaignMember', 'AccountId']]),
      ...PEOPLE.filter((one) => one.name === 'Campaign'),
      member,
    ];
    const columns = [
      ['Account.CampaignMembers', 'BudgetedCost'],
      ['Account.CampaignMembers', 'HasResponded'],
    ] as const;
    expect(
      refers(await analysed(reportType('Account', ['CampaignMembers'], columns), { descriptions })).slice(1),
    ).toEqual([
      'references CustomField:campaignmember.accountid [CampaignMembers] external',
      'references CustomField:campaign.budgetedcost [BudgetedCost] external',
      'references CustomField:campaignmember.hasresponded [HasResponded] external',
    ]);
    // The relationship of a person account by another name, which the shipped model holds.
    const person = await analysed(
      reportType('Account', ['PersonCampaignMembers'], [['Account.PersonCampaignMembers', 'BudgetedCost']]),
    );
    expect(refers(person).slice(1)).toEqual([
      'references CustomField:campaignmember.contactid [PersonCampaignMembers] external',
      'references CustomField:campaign.budgetedcost [BudgetedCost] external probable',
    ]);
  });

  it('is joined to the members of the campaign, whose fields are those of the campaign member', async () => {
    const analysis = await analysed(
      reportType(
        'Contact',
        ['CampaignMembers', 'CampaignMembers', 'Robots__r'],
        [
          ['Contact.CampaignMembers.CampaignMembers', 'Status'],
          ['Contact.CampaignMembers.Robots__r', 'Name'],
        ],
        fields,
      ),
      { descriptions: PEOPLE },
    );
    expect(refers(analysis).slice(1)).toEqual([
      'references CustomField:campaignmember.contactid [CampaignMembers] external',
      'references CustomField:campaignmember.campaignid [CampaignMembers] external',
      'references CustomField:campaignmember.status [Status] external',
    ]);
    expect(warnings(analysis)).toEqual([
      'PATH_NOT_FOLLOWED 7: it is not known which object the child relationship "Robots__r" of "CampaignMember" leads to, so it was not followed.',
      'PATH_NOT_FOLLOWED 15: nothing says which object "Name" is a field of, so it was not followed.',
    ]);
  });

  it('is not what the campaign itself joins', async () => {
    const analysis = await analysed(
      reportType('Campaign', ['CampaignMembers'], [['Campaign.CampaignMembers', 'Climate__c']], fields),
    );
    expect(refers(analysis).slice(1)).toEqual([
      'references CustomField:campaignmember.campaignid [CampaignMembers] external',
      'references CustomField:campaignmember.climate__c [Climate__c] resolved',
    ]);
  });

  it('is not followed through a relationship of a name that both of them have', async () => {
    const analysis = await analysed(
      reportType('Contact', ['CampaignMembers', 'Notes'], [['Contact.CampaignMembers', 'Status']], fields),
      {
        descriptions: PEOPLE.map((one) =>
          one.name === 'Campaign' || one.name === 'CampaignMember'
            ? {
                ...one,
                childRelationships: [
                  ...one.childRelationships,
                  { relationshipName: 'Notes', childSObject: 'Note', field: 'ParentId' },
                ],
              }
            : one,
        ),
      },
    );
    expect(warnings(analysis)).toEqual([
      'PATH_NOT_FOLLOWED 6: it is not known which object the child relationship "Notes" of "CampaignMember or Campaign" leads to, so it was not followed.',
    ]);
  });
});
