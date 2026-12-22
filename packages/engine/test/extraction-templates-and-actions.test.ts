/**
 * The analysis of email templates, report types and quick actions (decision record 0077), on small files that are
 * written here, for what the fixture project does not have. The fixture project has one of each, which its answer
 * key measures (`fixture-key.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { key, Source, told, xml } from './helpers/written-source.ts';

/**
 * An invoice with its lines and their payments, a lookup to an account and one to a contact, a field of the
 * account, a custom setting, and a user with a hierarchy field.
 */
const project = (): Source => {
  const source = new Source();
  source.object('Invoice__c', '<label>Invoice</label>');
  source.field('Invoice__c', 'Amount__c', '<type>Currency</type>');
  source.field('Invoice__c', 'Status__c', '<type>Picklist</type>');
  source.field(
    'Invoice__c',
    'Account__c',
    '<type>Lookup</type>',
    '<referenceTo>Account</referenceTo>',
    '<relationshipName>Invoices</relationshipName>',
  );
  source.object('Invoice_Line__c', '<label>Invoice Line</label>');
  source.field(
    'Invoice_Line__c',
    'Invoice__c',
    '<type>MasterDetail</type>',
    '<referenceTo>Invoice__c</referenceTo>',
    '<relationshipName>Lines</relationshipName>',
  );
  source.field('Invoice_Line__c', 'Quantity__c', '<type>Number</type>');
  source.object('Payment__c', '<label>Payment</label>');
  source.field(
    'Payment__c',
    'Line__c',
    '<type>Lookup</type>',
    '<referenceTo>Invoice_Line__c</referenceTo>',
    '<relationshipName>Payments</relationshipName>',
  );
  source.field('Payment__c', 'Amount__c', '<type>Currency</type>');
  source.field('Account', 'Tier__c', '<type>Picklist</type>');
  source.object('Settings__c', '<label>Settings</label>', '<customSettingsType>Hierarchy</customSettingsType>');
  source.field('Settings__c', 'Limit__c', '<type>Number</type>');
  source.field('User', 'Backup__c', '<type>Hierarchy</type>', '<relationshipName>Backups</relationshipName>');
  return source;
};

const analysed = async (source: Source, descriptions?: readonly ObjectDescription[]): Promise<SourceAnalysis> =>
  analyseSource(
    source.tree,
    (await resolveComponents(source.tree, [''])).components,
    descriptions === undefined ? {} : { descriptions },
  );

/** The issues of an analysis, as `severity CODE component message`. */
const issuesOf = (analysis: SourceAnalysis): string[] =>
  analysis.issues.map((issue) => `${issue.severity} ${issue.code} ${String(issue.componentKey)} ${issue.message}`);

describe('an email template', () => {
  const TEMPLATE = key('EmailTemplate', 'Billing/Overdue');
  const META = 'email/Billing/Overdue.email-meta.xml';
  const BODY = 'email/Billing/Overdue.email';

  /** The project with a template of these lines of metadata and this body, and what `change` adds. */
  const withTemplate = (
    meta: readonly string[],
    body: string | Uint8Array,
    change: (source: Source) => void = () => undefined,
  ): Source => {
    const source = project();
    change(source);
    source.file('email/Billing.emailFolder-meta.xml', xml('EmailFolder', '<name>Billing</name>'));
    source.file(META, xml('EmailTemplate', '<available>true</available>', ...meta));
    source.file(BODY, body);
    return source;
  };

  it('of the classic kind names an object and its field, the users, the org and a custom setting', async () => {
    const analysis = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<subject>Invoice {!Invoice__c.Name} is overdue</subject>', '<type>text</type>'],
        [
          'Dear {!Contact.FirstName},',
          'invoice {!Invoice__c.Amount__c} is due. See {!Invoice__c.Link}.',
          'From {!Sending_User.Email} to {!Receiving_User.Department} and {!User.Title}, of {!Organization.Name}.',
          'Limit: {!$Setup.Settings__c.Limit__c}. {!Invoice__c}',
        ].join('\n'),
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      // The subject, in the file of the metadata.
      '5:35 reads CustomField:invoice__c.name [Name] external merge-field',
      // The body. The link to the record is no field, and the object alone names nothing.
      '1:16 reads CustomField:contact.firstname [FirstName] external merge-field',
      '2:22 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
      '3:21 reads CustomField:user.email [Email] external merge-field',
      '3:48 reads CustomField:user.department [Department] external merge-field',
      '3:71 reads CustomField:user.title [Title] external merge-field',
      '3:97 reads CustomField:organization.name [Name] external merge-field',
      '4:29 reads CustomField:settings__c.limit__c [Limit__c] resolved merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
    // The component holds its two files, and is analysed by the reader of XML.
    expect(analysis.components.find((one) => one.key === TEMPLATE)).toMatchObject({ definition: { path: META } });
    expect(analysis.work.find((one) => one.origin === 'parser:xml')?.failedFiles).toBe(0);
  });

  it('of the classic kind reads a formula in a merge field, a lookup field by its relationship and the owner', async () => {
    const analysis = await analysed(
      withTemplate(
        [
          '<attachedDocuments>Shared/Terms.pdf</attachedDocuments>',
          '<letterhead>Billing_Letterhead</letterhead>',
          '<name>Overdue</name>',
          '<textOnly>{!IF(ISBLANK(Invoice__c.Status__c), &quot;none&quot;, Invoice__c.Amount__c)}</textOnly>',
          '<type>custom</type>',
        ],
        [
          'Owner {!Invoice__c.OwnerEmail}, made by {!Invoice__c.CreatedBy} for {!Contact.Account}.',
          '{!ApprovalRequest.Comments} {!TODAY()} {!Invoice__c.Owner.Email} {!Invoice__c.Amount__c +}',
          '{!Contract.OwnerExpirationNotice}',
        ].join('\n'),
        (source) => {
          source.file('documents/Shared.documentFolder-meta.xml', xml('DocumentFolder', '<name>Shared</name>'));
          source.file('documents/Shared/Terms.pdf', Uint8Array.of(0x25, 0x50, 0x44, 0x46));
          source.file('documents/Shared/Terms.pdf-meta.xml', xml('Document', '<name>Terms</name>'));
        },
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      // The letterhead, which the project does not hold, and the document, whose key has no ending.
      '5:17 references null [Billing_Letterhead] unresolved template',
      '4:24 references Document:shared/terms [Shared/Terms.pdf] resolved attachment',
      // The formula of the text version, whose names start as the merge fields do.
      '7:39 reads CustomField:invoice__c.status__c [Status__c] resolved merge-field',
      '7:80 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
      // The owner's address and the user who made the record are the lookup fields, and so is the account.
      '1:20 reads CustomField:invoice__c.ownerid [OwnerEmail] external merge-field',
      '1:54 reads CustomField:invoice__c.createdbyid [CreatedBy] external merge-field',
      '1:79 reads CustomField:contact.accountid [Account] external merge-field',
      // The request of an approval is no record, and a formula of no name names nothing.
      '2:53 reads CustomField:invoice__c.ownerid [Owner] external merge-field',
      '2:59 reads CustomField:user.email [Email] external merge-field',
      // A field of a contract that starts with Owner and is no field of the owner.
      '3:12 reads CustomField:contract.ownerexpirationnotice [OwnerExpirationNotice] external merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 2: a merge field holds "Invoice__c.Amount__c +", which is not read as a name.`,
    ]);
  });

  it('says which merge field it did not read, and which it did not find closed, in the body as in the subject', async () => {
    const analysis = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<subject>{!IF(true, 1} and {!Invoice__c.Amount__c</subject>', '<type>html</type>'],
        '<p>{!Invoice__c.Status__c}</p>\n<p>{!1abc} {!Invoice__c.Amount__c</p>',
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      '1:17 reads CustomField:invoice__c.status__c [Status__c] resolved merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${META}, line 5: a merge field in "subject" holds "IF(true, 1", which is not read as a name.`,
      `warning MERGE_FIELD_NOT_CLOSED ${TEMPLATE} ${META}, line 5: a merge field in "subject" is not closed. Nothing is read of it.`,
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 2: a merge field holds "1abc", which is not read as a name.`,
      `warning MERGE_FIELD_NOT_CLOSED ${TEMPLATE} ${BODY}, line 2: a merge field is not closed. Nothing is read of it.`,
    ]);
    // A merge field of the body stands in no element, and its details say none.
    expect(analysis.issues.find((one) => one.details?.['path'] === BODY)?.details).toEqual({
      path: BODY,
      line: 2,
      column: 6,
    });
  });

  it('of the Lightning kind names the sender, the org, the related record and any other object, and does not follow a field of the recipient nothing defines', async () => {
    const analysis = await analysed(
      withTemplate(
        [
          '<name>Overdue</name>',
          '<relatedEntityType>Invoice__c</relatedEntityType>',
          '<subject>{{{Invoice__c.Name}}} {!Invoice__c.Status__c}</subject>',
          '<type>custom</type>',
          '<uiType>SFX</uiType>',
        ],
        'Hello {{{Recipient.FirstName}}}, {{{Invoice__c.Amount__c}}} from {{{Sender.Email}}} of {{{Organization.Name}}}.\n{{{Opportunity.Name}}} {{{Invoice__c.Link}}} {{{Invoice__c.Amount__c}',
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      // The object of the related record.
      '5:24 references CustomObject:invoice__c [Invoice__c] resolved object',
      // A template made before Winter '19 writes its merge fields as a classic template does.
      '6:28 reads CustomField:invoice__c.name [Name] external merge-field',
      '6:49 reads CustomField:invoice__c.status__c [Status__c] resolved merge-field',
      '1:48 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
      '1:76 reads CustomField:user.email [Email] external merge-field',
      '1:104 reads CustomField:organization.name [Name] external merge-field',
      // An object that is not the one of the related record (decision record 0229).
      '2:16 reads CustomField:opportunity.name [Name] external merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `warning MERGE_FIELD_NOT_CLOSED ${TEMPLATE} ${BODY}, line 2: a merge field is not closed. Nothing is read of it.`,
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 1: it is not known which object "Recipient" holds, so "FirstName" after it was not followed.`,
    ]);

    // A template that Salesforce provides is of the same kind.
    const sample = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<type>custom</type>', '<uiType>SFX_Sample</uiType>'],
        '{{{Sender.Email}}}',
      ),
    );
    expect(told(sample, TEMPLATE)).toEqual(['1:11 reads CustomField:user.email [Email] external merge-field']);
  });

  it('of the Lightning kind reads a field of its recipient on each of a contact, a lead and a user that has it', async () => {
    const body = [
      '{{{Recipient.Wick__c}}} {{{Recipient.Glimmer__c}}} {{{Recipient.Taper__c}}}',
      '{{{Recipient.Id}}} {{{Recipient.Account.Name}}} {!Recipient.Wick__c}',
    ].join('\n');
    const source = withTemplate(
      ['<name>Overdue</name>', '<type>custom</type>', '<uiType>SFX</uiType>'],
      body,
      (one) => {
        one.field('Contact', 'Wick__c', '<type>Text</type>');
        one.field('User', 'Wick__c', '<type>Text</type>');
      },
    );
    // The org describes the lead with a field that no file of the snapshot defines.
    const descriptions: ObjectDescription[] = [
      {
        name: 'Lead',
        fields: [{ name: 'Glimmer__c', type: 'string', referenceTo: [], relationshipName: null }],
        childRelationships: [],
      },
    ];
    const analysis = await analysed(source, descriptions);
    expect(told(analysis, TEMPLATE)).toEqual([
      '1:14 reads CustomField:contact.wick__c [Wick__c] resolved merge-field',
      '1:14 reads CustomField:user.wick__c [Wick__c] resolved merge-field',
      '1:38 reads CustomField:lead.glimmer__c [Glimmer__c] external merge-field',
      '2:61 reads CustomField:contact.wick__c [Wick__c] resolved merge-field',
      '2:61 reads CustomField:user.wick__c [Wick__c] resolved merge-field',
    ]);
    const tiers = analysis.components.find((one) => one.key === TEMPLATE)?.references.map((one) => one.confidence);
    expect(new Set(tiers)).toEqual(new Set(['possible']));
    // A field none of the three defines, and a path through a relationship of the recipient, are not followed.
    expect(issuesOf(analysis)).toEqual([
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 1: it is not known which object "Recipient" holds, so "Taper__c" after it was not followed.`,
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 2: it is not known which object "Recipient" holds, so "Account.Name" after it was not followed.`,
    ]);

    // Without the description, the lead defines no such field either, and it is not followed.
    const withoutDescriptions = await analysed(source);
    expect(told(withoutDescriptions, TEMPLATE)).not.toContain(
      '1:38 reads CustomField:lead.glimmer__c [Glimmer__c] external merge-field',
    );
    expect(issuesOf(withoutDescriptions)).toContain(
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 1: it is not known which object "Recipient" holds, so "Glimmer__c" after it was not followed.`,
    );
  });

  it('of the Lightning kind still says it did not follow a field of its recipient that an object may have unseen', async () => {
    // A standard field: a file defines it on the contact, and the lead and the user have it in every org.
    const body = '{{{recipient.TITLE}}} {!IF(ISPICKVAL(Recipient.Wick__c, "Lit"), 1, 2)}';
    const source = withTemplate(
      ['<name>Overdue</name>', '<type>custom</type>', '<uiType>SFX</uiType>'],
      body,
      (one) => {
        one.field('Contact', 'Title', '<type>Text</type>');
        one.field('Contact', 'Wick__c', '<type>Picklist</type>');
      },
    );
    const fromFiles = await analysed(source);
    expect(told(fromFiles, TEMPLATE)).toEqual([
      '1:14 reads CustomField:contact.title [TITLE] resolved merge-field',
      '1:48 reads CustomField:contact.wick__c [Wick__c] resolved merge-field',
    ]);
    // The value of the picklist the formula compares the field with stays with the reference, as of any field.
    const wick = fromFiles.components
      .find((one) => one.key === TEMPLATE)
      ?.references.find((one) => one.to === 'CustomField:contact.wick__c');
    expect(wick?.attrs).toEqual({ via: 'merge-field', value: 'Lit' });
    // The custom field of no package is on the lead and the user only by a file, which the snapshot does not hold.
    expect(issuesOf(fromFiles)).toEqual([
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 1: it is not known which object "recipient" holds, so "TITLE" after it was not followed.`,
    ]);

    // Where the org described the lead and the user, their descriptions say which has the field.
    const described = (name: string, fields: readonly string[]): ObjectDescription => ({
      name,
      fields: fields.map((field) => ({ name: field, type: 'string', referenceTo: [], relationshipName: null })),
      childRelationships: [],
    });
    const fromOrg = await analysed(source, [described('Lead', ['Title']), described('User', ['Email'])]);
    expect(told(fromOrg, TEMPLATE)).toEqual([
      '1:14 reads CustomField:contact.title [TITLE] resolved merge-field',
      '1:14 reads CustomField:lead.title [TITLE] external merge-field',
      '1:48 reads CustomField:contact.wick__c [Wick__c] resolved merge-field',
    ]);
    expect(issuesOf(fromOrg)).toEqual([]);
  });

  it('of the Lightning kind takes a first name for an object where the template names no related record, in each form', async () => {
    const analysis = await analysed(
      withTemplate(
        [
          '<name>Overdue</name>',
          '<subject>{{{Invoice__c.Name}}} for {{{Contact.Wick__c}}}</subject>',
          '<type>custom</type>',
          '<uiType>SFX</uiType>',
        ],
        [
          'Dear {{{User.FirstName}}}, {{{Invoice__c.Amount__c}}}, {{Invoice__c.Status__c}}, {{{Invoice__c.Account__r.Tier__c}}}.',
          '{{{Lines}}} {{{Invoice__c.Link}}} {{{Ledger__c.Total__c}}} {!Invoice__c.Amount__c} {{{$Label.Greeting}}}',
          '{{{Settings__c.Limit__c}}} {{#each Lines}} {{{Invoice__c.Amount__c +}}}',
        ].join('\n'),
        (source) => {
          source.field('Contact', 'Wick__c', '<type>Text</type>');
        },
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      // The subject, in the file of the metadata.
      '5:28 reads CustomField:invoice__c.name [Name] external merge-field',
      '5:51 reads CustomField:contact.wick__c [Wick__c] resolved merge-field',
      // The body: a user, the invoice with three braces and with two, and a field of its account.
      '1:14 reads CustomField:user.firstname [FirstName] external merge-field',
      '1:42 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
      '1:69 reads CustomField:invoice__c.status__c [Status__c] resolved merge-field',
      '1:96 reads CustomField:invoice__c.account__c [Account__r] resolved merge-field',
      '1:107 reads CustomField:account.tier__c [Tier__c] resolved merge-field',
      // A custom object the snapshot does not hold, a label it does not hold, and a custom setting.
      '2:48 reads null [Total__c] unresolved merge-field',
      '2:94 references null [Greeting] unresolved merge-field',
      '3:16 reads CustomField:settings__c.limit__c [Limit__c] resolved merge-field',
      // The form of a template made before Winter '19, which is read after the other.
      '2:73 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);
    // Every one of them is as certain as in a classic template.
    const tiers = analysis.components.find((one) => one.key === TEMPLATE)?.references.map((one) => one.confidence);
    expect(new Set(tiers)).toEqual(new Set(['confirmed']));
    // A name alone and the link to a record name no field. What is no name is still said.
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 3: a merge field holds "#each Lines", which is not read as a name.`,
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 3: a merge field holds "Invoice__c.Amount__c +", which is not read as a name.`,
    ]);

    // The object of the related record is one of them, and another object beside it is read as well.
    const related = await analysed(
      withTemplate(
        [
          '<name>Overdue</name>',
          '<relatedEntityType>Account</relatedEntityType>',
          '<type>custom</type>',
          '<uiType>SFX</uiType>',
        ],
        '{{{Account.Tier__c}}} {{{Invoice__c.Amount__c}}}',
      ),
    );
    expect(told(related, TEMPLATE)).toEqual([
      '5:24 references CustomObject:account [Account] external object',
      '1:12 reads CustomField:account.tier__c [Tier__c] resolved merge-field',
      '1:37 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);
    expect(issuesOf(related)).toEqual([]);

    // A classic template writes no merge field with braces alone.
    const classic = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<type>html</type>'],
        '{{{Invoice__c.Amount__c}}} {{Invoice__c.Status__c}}',
      ),
    );
    expect(told(classic, TEMPLATE)).toEqual([]);
    expect(issuesOf(classic)).toEqual([]);
  });

  it('of the Lightning kind reads a first name as an object only where the snapshot knows an object of that name', async () => {
    const lightning = ['<name>Overdue</name>', '<type>custom</type>', '<uiType>SFX</uiType>'];
    const body = [
      'Dear {{{Greeting.Opening}}}, {{Greeting.Formal}}, {!Greeting.Tone}.',
      '{!IF(ISBLANK(Greeting.Warmth), Invoice__c.Name, "")} {{{Sending_User.Email}}} {{{ApprovalRequest.Comments}}}',
      '{{{Ledger__c.Total__c}}} {{{Greeting}}} {{{Greeting.Link}}}',
    ].join('\n');
    const analysis = await analysed(withTemplate(lightning, body));
    // What the code hands to the template under a name of its own names no field of an object. The name of a custom
    // object is one by its ending, also where the snapshot does not hold the object.
    expect(told(analysis, TEMPLATE)).toEqual([
      '3:14 reads null [Total__c] unresolved merge-field',
      '2:43 reads CustomField:invoice__c.name [Name] external merge-field',
    ]);
    // Each is said, in each of the forms, also in a formula. The first names of a classic template that stand for a
    // user or an approval are none of a Lightning template: nothing shows that it writes them. A name alone and the
    // link to a record name no field, whatever the first name is, so nothing is said of them.
    const notRead = (line: number, named: string, first: string): string =>
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line ${String(line)}: a merge field names "${named}", and the snapshot knows no object "${first}". It is not read.`;
    expect(issuesOf(analysis)).toEqual([
      notRead(1, 'Greeting.Opening', 'Greeting'),
      notRead(1, 'Greeting.Formal', 'Greeting'),
      notRead(2, 'Sending_User.Email', 'Sending_User'),
      notRead(2, 'ApprovalRequest.Comments', 'ApprovalRequest'),
      notRead(1, 'Greeting.Tone', 'Greeting'),
      notRead(2, 'Greeting.Warmth', 'Greeting'),
    ]);

    // The object of the related record is one whatever the snapshot knows of it, in any case of letters.
    const related = await analysed(
      withTemplate(
        [
          '<name>Overdue</name>',
          '<relatedEntityType>Greeting</relatedEntityType>',
          '<type>custom</type>',
          '<uiType>SFX</uiType>',
        ],
        '{{{Greeting.Opening}}} {{{greeting.Formal}}}',
      ),
    );
    expect(told(related, TEMPLATE)).toEqual([
      '5:24 references CustomObject:greeting [Greeting] external object',
      '1:13 reads CustomField:greeting.opening [Opening] external merge-field',
      '1:36 reads CustomField:greeting.formal [Formal] external merge-field',
    ]);
    expect(issuesOf(related)).toEqual([]);

    // An object the org lists is one, though the snapshot holds no file of it (decision record 0168).
    const source = withTemplate(lightning, '{{{Greeting.Opening}}}');
    const listed = analyseSource(source.tree, (await resolveComponents(source.tree, [''])).components, {
      objects: ['Greeting'],
    });
    expect(told(listed, TEMPLATE)).toEqual(['1:13 reads CustomField:greeting.opening [Opening] external merge-field']);
    expect(issuesOf(listed)).toEqual([]);
  });

  it('of the Lightning kind says where a first name that is no object stands, in either file', async () => {
    const analysis = await analysed(
      withTemplate(
        [
          '<name>Overdue</name>',
          '<subject>Re: {{{Greeting.Opening}}} &amp; {{{Invoice__c.Amount__c}}} {!Greeting.Tone}</subject>',
          '<type>custom</type>',
          '<uiType>SFX</uiType>',
        ],
        `  \n   {{{  Greeting.Opening  }}}\n{{{Greeting.${'Opening.'.repeat(40)}Tone}}}`,
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      '5:61 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);
    // The place is that of the first name, after an entity of the subject and after the white space of the body.
    expect(analysis.issues.map((issue) => [issue.code, issue.details])).toEqual([
      ['NAME_NOT_READ', { path: META, line: 5, column: 21 }],
      ['NAME_NOT_READ', { path: META, line: 5, column: 76 }],
      ['NAME_NOT_READ', { path: BODY, line: 2, column: 9 }],
      ['NAME_NOT_READ', { path: BODY, line: 3, column: 4 }],
    ]);
    // A long path is shown by its first 200 characters.
    const shown = `Greeting.${'Opening.'.repeat(40)}Tone`.slice(0, 200);
    expect(analysis.issues.at(-1)?.message).toBe(
      `${BODY}, line 3: a merge field names "${shown}", and the snapshot knows no object "Greeting". It is not read.`,
    );
  });

  it('of the Lightning kind reads a field as it is written, and takes over no form of a classic template', async () => {
    const body = '{Invoice__c.OwnerEmail} {Invoice__c.CreatedBy} {Invoice__c.Link}';
    const braces = (open: string, close: string): string => body.replaceAll('{', open).replaceAll('}', close);
    const lightning = await analysed(
      withTemplate(['<name>Overdue</name>', '<type>custom</type>', '<uiType>SFX</uiType>'], braces('{{{', '}}}')),
    );
    // Nothing shows that a Lightning template names the address of the owner as a field of the record, or a lookup
    // field of Salesforce by its relationship: the name is taken for the field it is written as. The link is none.
    expect(told(lightning, TEMPLATE)).toEqual([
      '1:15 reads CustomField:invoice__c.owneremail [OwnerEmail] external merge-field',
      '1:43 reads CustomField:invoice__c.createdby [CreatedBy] external merge-field',
    ]);
    expect(issuesOf(lightning)).toEqual([]);
    // A classic template names the field behind each.
    const classic = await analysed(withTemplate(['<name>Overdue</name>', '<type>html</type>'], braces('{!', '}')));
    expect(told(classic, TEMPLATE)).toEqual([
      '1:14 reads CustomField:invoice__c.ownerid [OwnerEmail] external merge-field',
      '1:39 reads CustomField:invoice__c.createdbyid [CreatedBy] external merge-field',
    ]);
  });

  it('names an asset file by its address, or by the name a retrieve writes for it, in the body of any kind', async () => {
    const withAsset = (source: Source): void => {
      source.file('contentassets/Lantern.asset', Uint8Array.of(0x89, 0x50, 0x4e, 0x47));
      source.file(
        'contentassets/Lantern.asset-meta.xml',
        xml(
          'ContentAsset',
          '<isVisibleByExternalUsers>true</isVisibleByExternalUsers>',
          '<masterLabel>Lantern</masterLabel>',
        ),
      );
    };
    const body = [
      '<img src="https://billing.example.com/file-asset-public/Stamp_Logo?oid=00D000000000000" alt="Stamp_Logo">',
      '<img src=\'/file-asset/Lantern?v=1\'> <img src="{[devName:Lantern]}" title="Lantern">',
      '<a href="/file-asset/Wax_Seal.png">x</a> /file-asset/folder/Lantern /file-asset-public/ /file-assets/Lantern',
      '{[devName:]} {[other:Lantern]} {[devName:Wax-Seal]} {[ devName:Lantern ]} url(/file-asset-public/Lantern)',
      '/file-asset/Wax%20Seal /file-asset/Wax-Seal /file-asset/Lantérn /file-asset/Lantern@2x /file-asset/Lantern+old',
      '<a href=/file-asset/Lantern>a</a> /file-asset/Lantern#top /file-asset/Lantern&amp;v=1 src=\\"/file-asset/Lantern\\"',
      "'/file-asset/Lantern' /file-asset/Lantern x /file-asset/Lantern\ty <td>/file-asset/Lantern</td> /file-asset/Lantern",
      '&quot;/file-asset/Lantern&quot; /file-asset/Lantern&apos; /file-asset/Lantern&lt; /file-asset/Lantern&gt;',
      '/file-asset/Lantern&#34; /file-asset/Lantern&#39; /file-asset/Lantern&#60; /file-asset/Lantern&#62;',
      '/file-asset/Lantern&nbsp; /file-asset/Lantern&#x22; /file-asset/Lantern&Lantern <b>/file-asset/Lantern.x</b>',
      '/file-asset/Lantern~1 /file-asset/Lantern',
    ].join('\n');
    const html = await analysed(withTemplate(['<name>Overdue</name>', '<type>html</type>'], body, withAsset));
    expect(told(html, TEMPLATE)).toEqual([
      // An asset the snapshot does not hold, on a host that can be that of another org.
      '1:57 references null [Stamp_Logo] unresolved address',
      // The asset of the snapshot: by the address of a user of the org, by its name, and by the address for everyone.
      '2:23 references ContentAsset:lantern [Lantern] resolved address',
      '2:57 references ContentAsset:lantern [Lantern] resolved address',
      '4:98 references ContentAsset:lantern [Lantern] resolved address',
      // A name ends at the end of the address: before a tag closes, a part starts and a text ends,
      '6:21 references ContentAsset:lantern [Lantern] resolved address',
      '6:47 references ContentAsset:lantern [Lantern] resolved address',
      '6:105 references ContentAsset:lantern [Lantern] resolved address',
      // before a quote, a space, a tab, a tag that opens and the end of a line,
      '7:14 references ContentAsset:lantern [Lantern] resolved address',
      '7:35 references ContentAsset:lantern [Lantern] resolved address',
      '7:57 references ContentAsset:lantern [Lantern] resolved address',
      '7:83 references ContentAsset:lantern [Lantern] resolved address',
      '7:108 references ContentAsset:lantern [Lantern] resolved address',
      // before the entity of a quote or of an angle bracket, by its name or by its number,
      '8:19 references ContentAsset:lantern [Lantern] resolved address',
      '8:45 references ContentAsset:lantern [Lantern] resolved address',
      '8:71 references ContentAsset:lantern [Lantern] resolved address',
      '8:95 references ContentAsset:lantern [Lantern] resolved address',
      '9:13 references ContentAsset:lantern [Lantern] resolved address',
      '9:38 references ContentAsset:lantern [Lantern] resolved address',
      '9:63 references ContentAsset:lantern [Lantern] resolved address',
      '9:88 references ContentAsset:lantern [Lantern] resolved address',
      // and where the body ends.
      '11:35 references ContentAsset:lantern [Lantern] resolved address',
    ]);
    const tiers = html.components.find((one) => one.key === TEMPLATE)?.references.map((one) => one.confidence);
    expect(new Set(tiers)).toEqual(new Set(['probable']));
    // An address whose name goes on with a character no name of an asset file holds, also an `&` that starts no
    // entity of a character that ends an address, an address with a folder or with no name, and a name in the form of
    // a retrieve that is none: the start of such a name is not taken for the asset, and each is said, with its place.
    // What only looks like one of the two forms is neither.
    const notKnown: [line: number, column: number, shown: string][] = [
      [3, 10, '/file-asset/Wax_Seal.png'],
      [3, 42, '/file-asset/folder/Lantern'],
      [3, 69, '/file-asset-public/'],
      [4, 1, '{[devName:]}'],
      [4, 32, '{[devName:Wax-Seal]}'],
      [5, 1, '/file-asset/Wax%20Seal'],
      [5, 24, '/file-asset/Wax-Seal'],
      [5, 45, '/file-asset/Lantérn'],
      [5, 65, '/file-asset/Lantern@2x'],
      [5, 88, '/file-asset/Lantern+old'],
      [6, 59, '/file-asset/Lantern&amp;v=1'],
      [10, 1, '/file-asset/Lantern&nbsp;'],
      [10, 27, '/file-asset/Lantern&#x22;'],
      [10, 53, '/file-asset/Lantern&Lantern'],
      [10, 84, '/file-asset/Lantern.x'],
      [11, 1, '/file-asset/Lantern~1'],
    ];
    expect(issuesOf(html)).toEqual(
      notKnown.map(
        ([line, , shown]) =>
          `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line ${String(line)}: the body holds "${shown}", which names an asset file in a form that is not known here. It is not read.`,
      ),
    );
    expect(html.issues.map((issue) => issue.details)).toEqual(
      notKnown.map(([line, column]) => ({ path: BODY, line, column })),
    );

    // A Lightning template names it the same way.
    const lightning = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<type>custom</type>', '<uiType>SFX</uiType>'],
        '<img src="{[devName:Lantern]}"> {{{Invoice__c.Amount__c}}}',
        withAsset,
      ),
    );
    expect(told(lightning, TEMPLATE)).toEqual([
      '1:21 references ContentAsset:lantern [Lantern] resolved address',
      '1:47 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);

    // So do a template of plain text and a Visualforce template, whose body is read as markup too.
    const text = await analysed(
      withTemplate(['<name>Overdue</name>', '<type>text</type>'], 'See /file-asset-public/Lantern', withAsset),
    );
    expect(told(text, TEMPLATE)).toEqual(['1:24 references ContentAsset:lantern [Lantern] resolved address']);
    const markup = [
      '<messaging:emailTemplate subject="Due" recipientType="Contact">',
      '<messaging:htmlEmailBody><img src="/file-asset/Lantern"/></messaging:htmlEmailBody>',
      '</messaging:emailTemplate>',
    ].join('\n');
    const visualforce = await analysed(
      withTemplate(['<name>Overdue</name>', '<type>visualforce</type>'], markup, withAsset),
    );
    expect(told(visualforce, TEMPLATE)).toEqual([
      '1:55 references CustomObject:contact [Contact] external object',
      '2:48 references ContentAsset:lantern [Lantern] resolved address',
    ]);
    expect(issuesOf(visualforce)).toEqual([]);
  });

  it('of the Visualforce kind takes the objects of the records from the attributes of its markup', async () => {
    const markup = [
      '<messaging:emailTemplate subject="Total > 0" recipientType="Contact" relatedToType="Invoice__c">',
      '<messaging:plainTextEmailBody>{!recipient.FirstName}, {!relatedTo.Amount__c} {!relatedTo.Account__r.Tier__c}',
      '<apex:repeat value="{!relatedTo.Lines__r}" var="line">{!line.Quantity__c}</apex:repeat> {!TEXT(relatedTo.Amount__c)}',
      '{!IF(relatedTo.Lines__r.size > 0, 1, 0)} {!relatedTo.Account__r} {!relatedTo.Notes__r.size}',
      '</messaging:plainTextEmailBody>',
      '</messaging:emailTemplate>',
    ].join('\n');
    const analysis = await analysed(withTemplate(['<name>Overdue</name>', '<type>visualforce</type>'], markup));
    expect(told(analysis, TEMPLATE)).toEqual([
      // The objects of the two records. A value of another attribute can hold a ">".
      '1:85 references CustomObject:invoice__c [Invoice__c] resolved object',
      '1:61 references CustomObject:contact [Contact] external object',
      '2:43 reads CustomField:contact.firstname [FirstName] external merge-field',
      '2:67 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
      '2:90 reads CustomField:invoice__c.account__c [Account__r] resolved merge-field',
      '2:101 reads CustomField:account.tier__c [Tier__c] resolved merge-field',
      // A child relationship of the record is the lookup field that defines it, and a formula is read.
      '3:33 references CustomField:invoice_line__c.invoice__c [Lines__r] resolved merge-field',
      '3:106 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
      // What follows a child relationship is no field of the child, and a relationship to a parent alone is its
      // lookup field.
      '4:16 references CustomField:invoice_line__c.invoice__c [Lines__r] resolved merge-field',
      '4:54 reads CustomField:invoice__c.account__c [Account__r] resolved merge-field',
    ]);
    // A variable that the markup declares is not known. Nor is a relationship that is neither a child relationship
    // nor a lookup field the project holds: its lookup field can have any name.
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 3: a merge field holds "line.Quantity__c", and the template knows no "line". It is not read.`,
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 4: it is not known which object the relationship "Notes__r" of "Invoice__c" leads to, so it was not followed.`,
    ]);
    expect(analysis.issues.at(-1)?.details).not.toHaveProperty('endsAt');

    // Without the attributes, nothing says which object a record is of, and a name the template does not know is
    // not read.
    const without = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<type>visualforce</type>'],
        '<messaging:emailTemplate subject="Overdue">{!relatedTo.Amount__c} {!Invoice__c.Amount__c}</messaging:emailTemplate>',
      ),
    );
    expect(told(without, TEMPLATE)).toEqual([]);
    expect(issuesOf(without)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 1: a merge field holds "Invoice__c.Amount__c", and the template knows no "Invoice__c". It is not read.`,
      `warning PATH_NOT_FOLLOWED ${TEMPLATE} ${BODY}, line 1: it is not known which object "relatedTo" holds, so "Amount__c" after it was not followed.`,
    ]);
  });

  it('of the Visualforce kind refers to each Visualforce component of the project its markup holds as a tag', async () => {
    const markup = [
      '<messaging:emailTemplate subject="Overdue" relatedToType="Invoice__c">',
      '<messaging:htmlEmailBody><c:Lantern invoice="{!relatedTo.Id}"/> <C:Wick/><apex:outputText value="1"/>',
      '<messaging:attachment filename="a.txt">x</messaging:attachment><glimmer:Taper/><c:9Beacon/>',
      '</messaging:htmlEmailBody>',
      '</messaging:emailTemplate>',
    ].join('\n');
    const withComponent = (source: Source): void => {
      source.file('components/Lantern.component', '<apex:component>\n<p>Lines</p>\n</apex:component>\n');
      source.file('components/Lantern.component-meta.xml', xml('ApexComponent', '<apiVersion>65.0</apiVersion>'));
    };
    const analysis = await analysed(
      withTemplate(['<name>Overdue</name>', '<type>visualforce</type>'], markup, withComponent),
    );
    // A tag of the namespace `c`, in any case, names a component of the project, which is unresolved where the
    // snapshot does not hold it. A tag of a namespace of Salesforce names nothing of the project.
    expect(told(analysis, TEMPLATE)).toEqual([
      '1:59 references CustomObject:invoice__c [Invoice__c] resolved object',
      '2:29 references ApexComponent:lantern [Lantern] resolved tag',
      '2:68 references null [Wick] unresolved tag',
    ]);
    // A tag of another namespace names a component of a package, and one of a name of a form not known here names
    // nothing that is known.
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 3: the markup holds "glimmer:Taper", a tag of a namespace or of a form that is not known here, so the Visualforce component it names is not known. It is not read.`,
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 3: the markup holds "c:9Beacon", a tag of a namespace or of a form that is not known here, so the Visualforce component it names is not known. It is not read.`,
    ]);

    // The name of a component is read in any case, its end tag names it no more, and a tag in a comment or in the
    // value of an attribute is no tag.
    const more = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<type>visualforce</type>'],
        [
          '<messaging:emailTemplate subject="Lines of <c:Wick/>">',
          '<C:LANTERN invoice="{!relatedTo.Id}"></C:LANTERN> <!-- <c:Wick/> -->',
          '</messaging:emailTemplate>',
        ].join('\n'),
        withComponent,
      ),
    );
    expect(told(more, TEMPLATE)).toEqual(['2:4 references ApexComponent:lantern [LANTERN] resolved tag']);
    expect(issuesOf(more)).toEqual([]);

    // Where the markup cannot be read on, in a comment, a tag or a section of CDATA that is not closed, a tag after that
    // place is not read, and the warning shows the line where it starts. The merge fields are read whole.
    const notClosed = async (body: string): Promise<Awaited<ReturnType<typeof analysed>>> =>
      analysed(withTemplate(['<name>Overdue</name>', '<type>visualforce</type>'], body, withComponent));
    const comment = await notClosed(
      '<messaging:emailTemplate subject="Overdue" relatedToType="Invoice__c">\n<c:Lantern/> <!-- not closed\n<c:Wick/> {!relatedTo.Name}',
    );
    expect(told(comment, TEMPLATE)).toEqual([
      '1:59 references CustomObject:invoice__c [Invoice__c] resolved object',
      '2:4 references ApexComponent:lantern [Lantern] resolved tag',
      '3:23 reads CustomField:invoice__c.name [Name] external merge-field',
    ]);
    expect(issuesOf(comment)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 2: the markup holds "<!-- not closed", which starts a comment that is not closed, so the markup is not read after it. A Visualforce component a tag there names is not known.`,
    ]);
    const tag = await notClosed('<messaging:emailTemplate subject="Overdue">\n<c:Lantern/> <c:Wick title="x');
    expect(told(tag, TEMPLATE)).toEqual(['2:4 references ApexComponent:lantern [Lantern] resolved tag']);
    expect(issuesOf(tag)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 2: the markup holds "<c:Wick title="x", which starts a tag that is not closed, so the markup is not read after it. A Visualforce component a tag there names is not known.`,
    ]);
    const section = await notClosed('<messaging:emailTemplate subject="Overdue">\n<c:Lantern/> <![CDATA[ <c:Wick/>');
    expect(told(section, TEMPLATE)).toEqual(['2:4 references ApexComponent:lantern [Lantern] resolved tag']);
    expect(issuesOf(section)).toEqual([
      `warning NAME_NOT_READ ${TEMPLATE} ${BODY}, line 2: the markup holds "<![CDATA[ <c:Wick/>", which starts a section of CDATA that is not closed, so the markup is not read after it. A Visualforce component a tag there names is not known.`,
    ]);

    // The body of a template of another kind is no markup: a tag in it names nothing.
    const html = await analysed(
      withTemplate(['<name>Overdue</name>', '<type>html</type>'], '<p><c:Lantern/></p>', withComponent),
    );
    expect(told(html, TEMPLATE)).toEqual([]);
    expect(issuesOf(html)).toEqual([]);
  });

  it('places a merge field of the body after a byte order mark and over lines that end in CRLF', async () => {
    const body = Buffer.concat([
      Uint8Array.of(0xef, 0xbb, 0xbf),
      Buffer.from('Dear é,\r\n\r\nthe sum is {!Invoice__c.Amount__c}.\r\n', 'utf8'),
    ]);
    const analysis = await analysed(withTemplate(['<name>Overdue</name>', '<type>text</type>'], body));
    expect(told(analysis, TEMPLATE)).toEqual([
      '3:25 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('says that a body that is no text in UTF-8 is not read, and reads the file of its metadata', async () => {
    const analysis = await analysed(
      withTemplate(
        ['<name>Overdue</name>', '<subject>{!Invoice__c.Amount__c}</subject>', '<type>text</type>'],
        Uint8Array.of(0x7b, 0x21, 0xe9, 0x7d),
      ),
    );
    expect(told(analysis, TEMPLATE)).toEqual([
      '5:27 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `error XML_NOT_UTF8 null ${BODY}: The bytes of the file are not text in UTF-8.`,
    ]);
    expect(analysis.work.find((one) => one.origin === 'parser:xml')?.failedFiles).toBe(1);
  });

  it('reads a body in ISO-8859-1 where the file of its metadata says so and the bytes are no UTF-8', async () => {
    const body = Buffer.from('Montant dû : {!Invoice__c.Amount__c}', 'latin1');
    const meta = ['<name>Overdue</name>', '<type>text</type>'];
    const analysis = await analysed(withTemplate(['<encodingKey>ISO-8859-1</encodingKey>', ...meta], body));
    expect(told(analysis, TEMPLATE)).toEqual([
      '1:27 reads CustomField:invoice__c.amount__c [Amount__c] resolved merge-field',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
    // Any other encoding is not read.
    const other = await analysed(withTemplate(['<encodingKey>Shift_JIS</encodingKey>', ...meta], body));
    expect(issuesOf(other)).toEqual([`error XML_NOT_UTF8 null ${BODY}: The bytes of the file are not text in UTF-8.`]);
  });

  it('reads nothing of the body where the file of its metadata is not that of an email template', async () => {
    const source = withTemplate([], '{!Invoice__c.Amount__c}');
    source.file(META, xml('EmailFolder', '<name>Overdue</name>'));
    const analysis = await analysed(source);
    expect(told(analysis, TEMPLATE)).toEqual([]);
    expect(issuesOf(analysis)).toEqual([
      `error METADATA_UNEXPECTED ${TEMPLATE} ${META} is the file of a EmailTemplate, and its root element is "EmailFolder".`,
    ]);
  });
});

describe('a report type', () => {
  const FILE = 'reportTypes/Invoices.reportType-meta.xml';
  const REPORT_TYPE = key('ReportType', 'Invoices');

  /** The project with a report type of these lines. */
  const withReportType = (lines: readonly string[], change: (source: Source) => void = () => undefined): Source => {
    const source = project();
    change(source);
    source.file(FILE, xml('ReportType', ...lines));
    return source;
  };
  /** A section with a column for each of these pairs of a table and a field. */
  const section = (...columns: (readonly [string, string])[]): string[] => [
    '<sections>',
    ...columns.flatMap(([table, field]) => [
      '    <columns>',
      `        <field>${field}</field>`,
      `        <table>${table}</table>`,
      '    </columns>',
    ]),
    '    <masterLabel>Fields</masterLabel>',
    '</sections>',
  ];

  it('names its object, the lookup field behind each child relationship it joins, and the fields it lists', async () => {
    const analysis = await analysed(
      withReportType([
        '<baseObject>Invoice__c</baseObject>',
        '<join>',
        '    <join>',
        '        <outerJoin>true</outerJoin>',
        '        <relationship>Payments__r</relationship>',
        '    </join>',
        '    <outerJoin>false</outerJoin>',
        '    <relationship>Lines__r</relationship>',
        '</join>',
        ...section(
          ['Invoice__c', 'Name'],
          ['Invoice__c', 'Amount__c'],
          ['Invoice__c', 'Account__c.Tier__c'],
          ['Invoice__c', 'Owner'],
          ['Invoice__c', 'Id'],
          ['Invoice__c.Lines__r', 'Quantity__c'],
          ['Invoice__c.Lines__r.Payments__r', 'Amount__c'],
        ),
      ]),
    );
    expect(told(analysis, REPORT_TYPE)).toEqual([
      '3:17 references CustomObject:invoice__c [Invoice__c] resolved object',
      '10:23 references CustomField:invoice_line__c.invoice__c [Lines__r] resolved join',
      '7:27 references CustomField:payment__c.line__c [Payments__r] resolved join',
      '14:20 references CustomField:invoice__c.name [Name] external listed-field',
      '18:20 references CustomField:invoice__c.amount__c [Amount__c] resolved listed-field',
      // A path through a lookup field, which a report type names by the field.
      '22:20 reads CustomField:invoice__c.account__c [Account__c] resolved listed-field',
      '22:31 references CustomField:account.tier__c [Tier__c] resolved listed-field',
      // A lookup field of Salesforce, named by its relationship. The id of the record is no field to refer to.
      '26:20 references CustomField:invoice__c.ownerid [Owner] external listed-field',
      '34:20 references CustomField:invoice_line__c.quantity__c [Quantity__c] resolved listed-field',
      '38:20 references CustomField:payment__c.amount__c [Amount__c] resolved listed-field',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('joins the child relationships every org has, a hierarchy, and one of a package', async () => {
    const ofAccount = await analysed(
      withReportType([
        '<baseObject>Account</baseObject>',
        '<join>',
        '    <join>',
        '        <relationship>Cases</relationship>',
        '    </join>',
        '    <relationship>Contacts</relationship>',
        '</join>',
        ...section(['Account.Contacts', 'Email'], ['Account.Contacts.Cases', 'Subject']),
      ]),
    );
    expect(told(ofAccount, REPORT_TYPE)).toEqual([
      '3:17 references CustomObject:account [Account] external object',
      '8:23 references CustomField:contact.accountid [Contacts] external join',
      '6:27 references CustomField:case.contactid [Cases] external join',
      '12:20 references CustomField:contact.email [Email] external listed-field',
      '16:20 references CustomField:case.subject [Subject] external listed-field',
    ]);
    expect(issuesOf(ofAccount)).toEqual([]);

    const ofUser = await analysed(
      withReportType([
        '<baseObject>User</baseObject>',
        '<join>',
        '    <relationship>Backups__r</relationship>',
        '</join>',
        ...section(['User.Backups__r', 'Department']),
      ]),
    );
    expect(told(ofUser, REPORT_TYPE)).toEqual([
      '3:17 references CustomObject:user [User] external object',
      '5:23 references CustomField:user.backup__c [Backups__r] resolved join',
      '9:20 references CustomField:user.department [Department] external listed-field',
    ]);

    // A field of a package names its relationship without the prefix, which the relationship has.
    const ofPackage = await analysed(
      withReportType(
        [
          '<baseObject>Invoice__c</baseObject>',
          '<join>',
          '    <relationship>ns__Shipments__r</relationship>',
          '</join>',
          ...section(['Invoice__c.ns__Shipments__r', 'ns__Weight__c']),
        ],
        (source) => {
          source.object('ns__Shipment__c', '<label>Shipment</label>');
          source.field(
            'ns__Shipment__c',
            'ns__Invoice__c',
            '<type>Lookup</type>',
            '<referenceTo>Invoice__c</referenceTo>',
            '<relationshipName>Shipments</relationshipName>',
          );
        },
      ),
    );
    expect(told(ofPackage, REPORT_TYPE)).toEqual([
      '3:17 references CustomObject:invoice__c [Invoice__c] resolved object',
      '5:23 references CustomField:ns__shipment__c.ns__invoice__c [ns__Shipments__r] resolved join',
      '9:20 references CustomField:ns__shipment__c.ns__weight__c [ns__Weight__c] external listed-field',
    ]);
  });

  it('says where it does not know which object a child relationship leads to, and follows nothing behind it', async () => {
    const analysis = await analysed(
      withReportType(
        [
          '<baseObject>Invoice__c</baseObject>',
          '<join>',
          '    <join>',
          '        <relationship>Payments__r</relationship>',
          '    </join>',
          '    <relationship>Notes__r</relationship>',
          '</join>',
          ...section(['Invoice__c.Notes__r', 'Text__c'], ['Invoice__c.Notes__r.Payments__r', 'Amount__c']),
        ],
        // Two fields define the relationship of the lines: it is not known which one a report type joins.
        (source) => {
          source.field(
            'Payment__c',
            'Invoice__c',
            '<type>Lookup</type>',
            '<referenceTo>Invoice__c</referenceTo>',
            '<relationshipName>Lines</relationshipName>',
          );
        },
      ),
    );
    expect(told(analysis, REPORT_TYPE)).toEqual([
      '3:17 references CustomObject:invoice__c [Invoice__c] resolved object',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `warning PATH_NOT_FOLLOWED ${REPORT_TYPE} ${FILE}, line 8: it is not known which object the child relationship "Notes__r" of "Invoice__c" leads to, so it was not followed.`,
      `warning PATH_NOT_FOLLOWED ${REPORT_TYPE} ${FILE}, line 12: nothing says which object "Text__c" is a field of, so it was not followed.`,
      `warning PATH_NOT_FOLLOWED ${REPORT_TYPE} ${FILE}, line 16: nothing says which object "Amount__c" is a field of, so it was not followed.`,
    ]);
    // The lookup field behind the relationship can have any name: the warning says nothing of the end of a path,
    // and bears on every answer about what refers to a component (decision record 0077).
    expect(analysis.issues[0]?.details).toEqual({
      path: FILE,
      line: 8,
      column: 23,
      relationship: 'Notes__r',
      notFollowed: [],
      origin: 'parser:xml',
    });

    const twice = await analysed(
      withReportType(
        ['<baseObject>Invoice__c</baseObject>', '<join>', '    <relationship>Lines__r</relationship>', '</join>'],
        (source) => {
          source.field(
            'Payment__c',
            'Invoice__c',
            '<type>Lookup</type>',
            '<referenceTo>Invoice__c</referenceTo>',
            '<relationshipName>Lines</relationshipName>',
          );
        },
      ),
    );
    expect(told(twice, REPORT_TYPE)).toEqual(['3:17 references CustomObject:invoice__c [Invoice__c] resolved object']);
    expect(issuesOf(twice)).toEqual([
      `warning PATH_NOT_FOLLOWED ${REPORT_TYPE} ${FILE}, line 5: it is not known which object the child relationship "Lines__r" of "Invoice__c" leads to, so it was not followed.`,
    ]);
  });

  it('does not read a table that does not start at its object, nor a column that is no name', async () => {
    const analysis = await analysed(
      withReportType([
        '<baseObject>Invoice__c</baseObject>',
        ...section(['Account', 'Tier__c'], ['Invoice__c', 'Amount__c + 1'], ['Invoice__c', 'Status__c']),
      ]),
    );
    expect(told(analysis, REPORT_TYPE)).toEqual([
      '3:17 references CustomObject:invoice__c [Invoice__c] resolved object',
      '14:20 references CustomField:invoice__c.status__c [Status__c] resolved listed-field',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${REPORT_TYPE} ${FILE}, line 7: the element "table" holds "Account", and "Account" is not the object of the report type. It is not read.`,
      `warning NAME_NOT_READ ${REPORT_TYPE} ${FILE}, line 10: the element "field" holds "Amount__c + 1", which is not read as a name.`,
    ]);
  });
});

describe('a quick action', () => {
  const ACTIONS = 'quickActions/';

  /** The project with an action of this full name and these lines. */
  const withAction = (fullName: string, lines: readonly string[]): Source => {
    const source = project();
    source.file(`${ACTIONS}${fullName}.quickAction-meta.xml`, xml('QuickAction', ...lines));
    return source;
  };
  const override = (field: string, value: string): string[] => [
    '<fieldOverrides>',
    `    <field>${field}</field>`,
    `    ${value}`,
    '</fieldOverrides>',
  ];

  it('that updates its record writes fields of its own object, and reads what the formulas of the values name', async () => {
    const analysis = await analysed(
      withAction('Invoice__c.Mark_Paid', [
        ...override('Status__c', '<literalValue>Paid</literalValue>'),
        ...override('Amount__c', '<formula>Invoice__c.Amount__c * 2 + $User.Department</formula>'),
        ...override('Account__c', '<formula>Account.Id</formula>'),
        '<label>Mark Paid</label>',
        '<type>Update</type>',
      ]),
    );
    const action = key('QuickAction', 'Invoice__c.Mark_Paid');
    expect(told(analysis, action)).toEqual([
      '4:16 writes CustomField:invoice__c.status__c [Status__c] resolved assignment',
      '8:16 writes CustomField:invoice__c.amount__c [Amount__c] resolved assignment',
      '12:16 writes CustomField:invoice__c.account__c [Account__c] resolved assignment',
      '9:29 reads CustomField:invoice__c.amount__c [Amount__c] resolved formula',
      '9:51 reads CustomField:user.department [Department] external formula',
    ]);
    expect(issuesOf(analysis)).toEqual([
      `warning NAME_NOT_READ ${action} ${ACTIONS}Invoice__c.Mark_Paid.quickAction-meta.xml, line 13: the formula in "formula" holds "Account.Id", and "Account" is not the object of the record the action runs on. It is not read.`,
    ]);
    // The formula is read by the reader of formulas.
    expect(analysis.work.find((one) => one.origin === 'parser:formula')).toMatchObject({
      components: 1,
      failedFiles: 0,
    });
  });

  it('that creates records names their object, and writes their fields and the lookup field to its own record', async () => {
    const analysis = await analysed(
      withAction('Invoice__c.New_Line', [
        ...override('Quantity__c', '<formula>1</formula>'),
        '<label>New Line</label>',
        '<targetObject>Invoice_Line__c</targetObject>',
        '<targetParentField>Invoice__c</targetParentField>',
        '<type>Create</type>',
      ]),
    );
    expect(told(analysis, key('QuickAction', 'Invoice__c.New_Line'))).toEqual([
      '8:19 references CustomObject:invoice_line__c [Invoice_Line__c] resolved object',
      '9:24 writes CustomField:invoice_line__c.invoice__c [Invoice__c] resolved assignment',
      '4:16 writes CustomField:invoice_line__c.quantity__c [Quantity__c] resolved assignment',
    ]);

    // A lookup field of Salesforce is named by its relationship.
    const ofAccount = await analysed(
      withAction('Account.New_Contact', [
        ...override('Department', '<literalValue>Billing</literalValue>'),
        '<label>New Contact</label>',
        '<targetObject>Contact</targetObject>',
        '<targetParentField>Account</targetParentField>',
        '<type>Create</type>',
      ]),
    );
    expect(told(ofAccount, key('QuickAction', 'Account.New_Contact'))).toEqual([
      '8:19 references CustomObject:contact [Contact] external object',
      '9:24 writes CustomField:contact.accountid [Account] external assignment',
      '4:16 writes CustomField:contact.department [Department] external assignment',
    ]);
    expect(issuesOf(ofAccount)).toEqual([]);
  });

  it('names the record type of the records it creates, and the email template it starts with', async () => {
    const source = withAction('Account.New_Invoice', [
      '<label>New Invoice</label>',
      '<targetObject>Invoice__c</targetObject>',
      '<targetParentField>Account__c</targetParentField>',
      '<targetRecordType>Invoice__c.Credit_Note</targetRecordType>',
      '<type>Create</type>',
    ]);
    source.file(
      'objects/Invoice__c/recordTypes/Credit_Note.recordType-meta.xml',
      xml('RecordType', '<fullName>Credit_Note</fullName>', '<active>true</active>', '<label>Credit Note</label>'),
    );
    expect(told(await analysed(source), key('QuickAction', 'Account.New_Invoice'))).toEqual([
      '4:19 references CustomObject:invoice__c [Invoice__c] resolved object',
      '6:34 references RecordType:invoice__c.credit_note [Credit_Note] resolved assignment',
      '5:24 writes CustomField:invoice__c.account__c [Account__c] resolved assignment',
    ]);

    // A record type is named by its object and its name. Any other name is not read.
    const alone = await analysed(
      withAction('Account.New_Invoice', [
        '<label>New Invoice</label>',
        '<targetObject>Invoice__c</targetObject>',
        '<targetRecordType>Credit_Note</targetRecordType>',
        '<type>Create</type>',
      ]),
    );
    expect(issuesOf(alone)).toEqual([
      `warning NAME_NOT_READ ${key('QuickAction', 'Account.New_Invoice')} ${ACTIONS}Account.New_Invoice.quickAction-meta.xml, line 5: the element "targetRecordType" holds "Credit_Note", which is not read as a name.`,
    ]);

    // An action that sends email names its template by its folder and its name. A task names the record it is
    // about by the relationship What.
    const email = withAction('Invoice__c.Send', [
      '<label>Send</label>',
      '<quickActionSendEmailOptions>',
      '    <defaultEmailTemplateName>Billing/Overdue</defaultEmailTemplateName>',
      '    <ignoreDefaultEmailTemplateSubject>false</ignoreDefaultEmailTemplateSubject>',
      '</quickActionSendEmailOptions>',
      '<targetObject>OutgoingEmail</targetObject>',
      '<type>SendEmail</type>',
    ]);
    email.file('email/Billing.emailFolder-meta.xml', xml('EmailFolder', '<name>Billing</name>'));
    email.file(
      'email/Billing/Overdue.email-meta.xml',
      xml('EmailTemplate', '<name>Overdue</name>', '<type>text</type>'),
    );
    email.file('email/Billing/Overdue.email', 'Overdue');
    email.file(
      `${ACTIONS}Account.Log.quickAction-meta.xml`,
      xml(
        'QuickAction',
        '<label>Log</label>',
        '<targetObject>Task</targetObject>',
        '<targetParentField>What</targetParentField>',
        '<type>LogACall</type>',
      ),
    );
    const sent = await analysed(email);
    expect(told(sent, key('QuickAction', 'Invoice__c.Send'))).toEqual([
      '8:19 references CustomObject:outgoingemail [OutgoingEmail] external object',
      '5:43 references EmailTemplate:billing/overdue [Overdue] resolved template',
    ]);
    expect(told(sent, key('QuickAction', 'Account.Log'))).toEqual([
      '4:19 references CustomObject:task [Task] external object',
      '5:24 writes CustomField:task.whatid [What] external assignment',
    ]);
    expect(issuesOf(sent)).toEqual([]);
  });

  it('shows in its layout fields of the object whose records it sets, sets those the user types in, and an empty space names nothing', async () => {
    const lines = (target: string): string[] => [
      '<label>New Line</label>',
      '<quickActionLayout>',
      '    <layoutSectionStyle>TwoColumnsLeftToRight</layoutSectionStyle>',
      '    <quickActionLayoutColumns>',
      '        <quickActionLayoutItems>',
      '            <emptySpace>false</emptySpace>',
      '            <field>Quantity__c</field>',
      '            <uiBehavior>Required</uiBehavior>',
      '        </quickActionLayoutItems>',
      '        <quickActionLayoutItems>',
      '            <emptySpace>true</emptySpace>',
      '            <uiBehavior>Edit</uiBehavior>',
      '        </quickActionLayoutItems>',
      '        <quickActionLayoutItems>',
      '            <emptySpace>false</emptySpace>',
      '            <field>Invoice__c</field>',
      '            <uiBehavior>Readonly</uiBehavior>',
      '        </quickActionLayoutItems>',
      '    </quickActionLayoutColumns>',
      '    <quickActionLayoutColumns/>',
      '</quickActionLayout>',
      ...(target === '' ? [] : [`<targetObject>${target}</targetObject>`]),
      '<type>Create</type>',
    ];
    const analysis = await analysed(withAction('Invoice__c.New_Line', lines('Invoice_Line__c')));
    expect(told(analysis, key('QuickAction', 'Invoice__c.New_Line'))).toEqual([
      '24:19 references CustomObject:invoice_line__c [Invoice_Line__c] resolved object',
      // The user types in the quantity, and only sees the invoice.
      '9:24 reads CustomField:invoice_line__c.quantity__c [Quantity__c] resolved listed-field',
      '9:24 writes CustomField:invoice_line__c.quantity__c [Quantity__c] resolved listed-field',
      '18:24 reads CustomField:invoice_line__c.invoice__c [Invoice__c] resolved listed-field',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
    // A global action without an object: nothing says whose field the layout shows.
    const global = await analysed(withAction('New_Line', lines('')));
    expect(told(global, key('QuickAction', 'New_Line'))).toEqual([]);
    expect(issuesOf(global)).toEqual([
      `warning PATH_NOT_FOLLOWED ${key('QuickAction', 'New_Line')} ${ACTIONS}New_Line.quickAction-meta.xml, line 9: nothing says which object "Quantity__c" is a field of, so it was not followed.`,
      `warning PATH_NOT_FOLLOWED ${key('QuickAction', 'New_Line')} ${ACTIONS}New_Line.quickAction-meta.xml, line 18: nothing says which object "Invoice__c" is a field of, so it was not followed.`,
    ]);
  });

  it('that is global runs on no record: a name in a formula is not read, and a field of no object is not followed', async () => {
    const withTarget = await analysed(
      withAction('New_Invoice', [
        ...override('Status__c', '<literalValue>Draft</literalValue>'),
        ...override('Amount__c', '<formula>Invoice__c.Amount__c</formula>'),
        '<label>New Invoice</label>',
        '<targetObject>Invoice__c</targetObject>',
        '<type>Create</type>',
      ]),
    );
    const global = key('QuickAction', 'New_Invoice');
    expect(told(withTarget, global)).toEqual([
      '12:19 references CustomObject:invoice__c [Invoice__c] resolved object',
      '4:16 writes CustomField:invoice__c.status__c [Status__c] resolved assignment',
      '8:16 writes CustomField:invoice__c.amount__c [Amount__c] resolved assignment',
    ]);
    expect(issuesOf(withTarget)).toEqual([
      `warning NAME_NOT_READ ${global} ${ACTIONS}New_Invoice.quickAction-meta.xml, line 9: the formula in "formula" holds "Invoice__c.Amount__c", and "Invoice__c" is not the object of the record the action runs on. It is not read.`,
    ]);

    const without = await analysed(
      withAction('Log_Note', [
        ...override('Subject', '<literalValue>Note</literalValue>'),
        '<label>Log a Note</label>',
        '<type>LogACall</type>',
      ]),
    );
    expect(told(without, key('QuickAction', 'Log_Note'))).toEqual([]);
    expect(issuesOf(without)).toEqual([
      `warning PATH_NOT_FOLLOWED ${key('QuickAction', 'Log_Note')} ${ACTIONS}Log_Note.quickAction-meta.xml, line 4: nothing says which object "Subject" is a field of, so it was not followed.`,
    ]);
  });

  it('calls the flow it starts, and names the component, page or canvas app it opens', async () => {
    /** The references of an action that opens what `element` names, with the files of that in the project. */
    const opened = async (
      fullName: string,
      element: string,
      name: string,
      type: string,
      ...files: (readonly [string, string])[]
    ): Promise<string[]> => {
      const source = withAction(fullName, [
        '<label>Open</label>',
        `<${element}>${name}</${element}>`,
        `<type>${type}</type>`,
      ]);
      for (const [path, content] of files) source.file(path, content);
      return told(await analysed(source), key('QuickAction', fullName));
    };
    const flow = xml(
      'Flow',
      '<label>Recalculate</label>',
      '<processType>AutoLaunchedFlow</processType>',
      '<status>Active</status>',
    );
    expect(
      await opened('Invoice__c.Recalculate', 'flowDefinition', 'Invoice_Recalculate', 'Flow', [
        'flows/Invoice_Recalculate.flow-meta.xml',
        flow,
      ]),
    ).toEqual(['4:21 calls Flow:invoice_recalculate [Invoice_Recalculate] resolved action']);
    expect(
      await opened(
        'Invoice__c.Pay',
        'lightningWebComponent',
        'payInvoice',
        'LightningWebComponent',
        ['lwc/payInvoice/payInvoice.js', 'export default class {}\n'],
        ['lwc/payInvoice/payInvoice.js-meta.xml', xml('LightningComponentBundle', '<isExposed>true</isExposed>')],
      ),
    ).toEqual(['4:28 references LightningComponentBundle:payinvoice [payInvoice] resolved action']);
    expect(
      await opened(
        'Invoice__c.Refund',
        'lightningComponent',
        'refundInvoice',
        'LightningComponent',
        ['aura/refundInvoice/refundInvoice.cmp', '<aura:component/>\n'],
        ['aura/refundInvoice/refundInvoice.cmp-meta.xml', xml('AuraDefinitionBundle', '<apiVersion>66.0</apiVersion>')],
      ),
    ).toEqual(['4:25 references AuraDefinitionBundle:refundinvoice [refundInvoice] resolved action']);
    expect(
      await opened(
        'Invoice__c.Print',
        'page',
        'InvoicePrint',
        'VisualforcePage',
        ['pages/InvoicePrint.page', '<apex:page/>\n'],
        ['pages/InvoicePrint.page-meta.xml', xml('ApexPage', '<label>Print</label>')],
      ),
    ).toEqual(['4:11 references ApexPage:invoiceprint [InvoicePrint] resolved action']);
    expect(
      await opened('Invoice__c.Ledger', 'canvas', 'Ledger_App', 'Canvas', [
        'connectedApps/Ledger_App.connectedApp-meta.xml',
        xml('ConnectedApp', '<contactEmail>billing@example.com</contactEmail>', '<label>Ledger</label>'),
      ]),
    ).toEqual(['4:13 references ConnectedApp:ledger_app [Ledger_App] resolved action']);
    // Where the project does not hold it, the name is not found.
    expect(await opened('Invoice__c.Print', 'page', 'InvoicePrint', 'VisualforcePage')).toEqual([
      '4:11 references null [InvoicePrint] unresolved action',
    ]);
  });

  it('names the static resource it shows as its icon', async () => {
    const source = withAction('Invoice__c.Recalculate', [
      '<icon>Lamp</icon>',
      '<label>Recalculate</label>',
      '<type>Flow</type>',
    ]);
    source.file('staticresources/Lamp.resource', 'GIF89a');
    source.file(
      'staticresources/Lamp.resource-meta.xml',
      xml('StaticResource', '<cacheControl>Public</cacheControl>', '<contentType>image/gif</contentType>'),
    );
    const analysis = await analysed(source);
    const ACTION = key('QuickAction', 'Invoice__c.Recalculate');
    expect(told(analysis, ACTION)).toEqual(['3:11 references StaticResource:lamp [Lamp] resolved icon']);
    const [icon] = analysis.components.find((one) => one.key === ACTION)?.references ?? [];
    expect([icon?.confidence, icon?.origin]).toEqual(['confirmed', 'parser:xml']);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('names a static resource the project does not hold by its icon, and nothing by an icon of another form', async () => {
    const ACTION = key('QuickAction', 'Invoice__c.Recalculate');
    const missing = await analysed(withAction('Invoice__c.Recalculate', ['<icon>Lamp</icon>', '<type>Flow</type>']));
    expect(told(missing, ACTION)).toEqual(['3:11 references null [Lamp] unresolved icon']);
    expect(issuesOf(missing)).toEqual([]);

    // The value of an icon of another form names no static resource the reader knows, and says nothing.
    for (const value of ['Icons/Lamp.png', 'Lamp.png', '$Resource.Lamp', 'a lamp']) {
      const other = await analysed(
        withAction('Invoice__c.Recalculate', [`<icon>${value}</icon>`, '<type>Flow</type>']),
      );
      expect([value, told(other, ACTION), issuesOf(other)]).toEqual([value, [], []]);
    }
  });
});
