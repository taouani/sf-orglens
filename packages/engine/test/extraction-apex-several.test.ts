/**
 * What Apex reads after a relationship that leads to records of several objects, as `Owner.Name` of a case, whose owner
 * is a user or a queue (decision record 0260). Each class is written here, and the objects are those of Salesforce.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { shippedStandardModel, standardObjectsFor } from '../src/api/standard-model.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const field = (
  name: string,
  type = 'string',
  referenceTo: readonly string[] = [],
  relationshipName: string | null = null,
): ObjectDescription['fields'][number] => ({ name, type, referenceTo, relationshipName });

const described = (name: string, ...fields: ObjectDescription['fields'][number][]): ObjectDescription => ({
  name,
  fields: [field('Id', 'id'), field('Name'), ...fields],
  childRelationships: [],
});

const OWNER = field('OwnerId', 'reference', ['Group', 'User'], 'Owner');

/** What an org describes: a user has a profile and a manager, and a group has neither. */
const OF_AN_ORG: readonly ObjectDescription[] = [
  described('Case', OWNER, field('ContactId', 'reference', ['Contact'], 'Contact')),
  described('Contact', field('OwnerId', 'reference', ['User'], 'Owner')),
  described('Lead', OWNER),
  described('Group', field('Email'), field('Type')),
  described('User', field('Email'), field('ProfileId', 'reference', ['Profile'], 'Profile')),
  described('Profile'),
  described(
    'Task',
    field('WhoId', 'reference', ['Contact', 'Lead'], 'Who'),
    field(
      'WhatId',
      'reference',
      Array.from({ length: 11 }, (_, at) => `Tile_${String(at)}__c`),
      'What',
    ),
  ),
  described('Swatch__c', field('Of__c', 'reference', ['Contact', 'Tint__c'], 'Of__r')),
];

/** The notes of a record, behind a lookup that the description of `Note` lacks. */
const NOTES = { childSObject: 'Note', field: 'ParentId', relationshipName: 'Notes' };

const withEmail = (one: ObjectDescription): ObjectDescription => ({ ...one, fields: [...one.fields, field('Email')] });

/** What the methods of a class refer to, with the tier, and what they do not follow, by the name of the method. */
function readsOf(
  members: readonly string[],
  given: {
    readonly descriptions?: readonly ObjectDescription[];
    readonly model?: boolean;
    readonly kind?: 'reads' | 'writes' | 'references';
  },
): Record<string, string[]> {
  const source = new ApexSource();
  source.apexClass('Sorter', ['public class Sorter {', ...members, '}', ''].join('\n'));
  const { components, issues } = analyseSource(source.tree, source.listed, {
    apex: reader,
    ...(given.descriptions === undefined ? {} : { descriptions: given.descriptions }),
    ...(given.model === true ? { standard: standardObjectsFor(shippedStandardModel(), undefined) } : {}),
  });
  const read: Record<string, string[]> = {};
  const nameOf = (key: string): string => /#method:([a-z0-9]+)/.exec(key)?.[1] ?? key;
  for (const { references } of components) {
    for (const { from, to, toNameRaw, kind, confidence } of references) {
      if (kind !== (given.kind ?? 'reads')) continue;
      (read[nameOf(from)] ??= []).push(`${to?.replace(/^\w+:/, '') ?? `no ${toNameRaw}`} ${confidence}`);
    }
  }
  for (const { componentKey, code, details } of issues) {
    const { relationship, notFollowed, name } = details ?? {};
    (read[nameOf(componentKey ?? '')] ??= []).push(`${code} ${JSON.stringify([relationship, notFollowed ?? name])}`);
  }
  return read;
}

describe('a relationship to records of several objects', () => {
  it('reads the field of each object that has it, and of the only one that has it', () => {
    expect(
      readsOf(
        [
          'void both(Case one) { String text = one.Owner.Name; }',
          'void only(Case one) { String text = one.Owner.Profile.Name; }',
          // `Type` is the name of the object of the record.
          "void kind(Case one) { Boolean isQueue = one.Owner.Type == 'Queue'; }",
          'void id(Case one) { Id owner = one.Owner.Id; }',
          'void none(Case one) { String text = one.Owner.Gloss__c; }',
          'void known(Case one) { String text = one.Contact.Owner.Email; }',
        ],
        { descriptions: OF_AN_ORG },
      ),
    ).toEqual({
      both: ['case.ownerid confirmed', 'group.name possible', 'user.name possible'],
      only: ['case.ownerid confirmed', 'user.profileid probable', 'profile.name probable'],
      kind: ['case.ownerid confirmed'],
      id: ['case.ownerid confirmed'],
      none: ['case.ownerid confirmed', 'PATH_NOT_FOLLOWED ["Owner",["Gloss__c"]]'],
      known: ['case.contactid confirmed', 'contact.ownerid confirmed', 'user.email confirmed'],
    });
  });

  it('goes on from each object, and stops where the relationship can lead to nearly any or to one not known', () => {
    expect(
      readsOf(
        [
          'void two(Task one) { String text = one.Who.Owner.Email; }',
          'void any(Task one) { String text = one.What.Name; }',
          'void path(Task one) { String text = one.What.Owner.Name; }',
          // Nothing says which fields `Tint__c` has.
          'void unseen(Swatch__c one) { String text = one.Of__r.Name; }',
        ],
        { descriptions: OF_AN_ORG },
      ),
    ).toEqual({
      two: [
        'task.whoid confirmed',
        'contact.ownerid possible',
        'lead.ownerid possible',
        'group.email possible',
        'user.email possible',
      ],
      any: ['task.whatid confirmed', 'PATH_NOT_FOLLOWED ["What",["Name"]]'],
      path: ['task.whatid confirmed', 'PATH_NOT_FOLLOWED ["What",["Owner","Name"]]'],
      unseen: ['swatch__c.of__c confirmed', 'contact.name possible', 'PATH_NOT_FOLLOWED ["Of__r",["Name"]]'],
    });
  });

  it('reads them in a query, in a text and by the name that a method is given', () => {
    const fields = ['case.ownerid', 'group.name', 'user.name'];
    const named = readsOf(
      [
        "List<Case> soql() { return [SELECT Owner.Name, Owner.Type FROM Case WHERE Owner.Type = 'User']; }",
        "List<Case> text() { return Database.query('SELECT Owner.Name FROM Case ORDER BY Owner.Type'); }",
        "Object get(Case one) { return one.Owner.get('Name'); }",
        "Object record(Case one) { return one.getSObject('Owner').get('Name'); }",
      ],
      { descriptions: OF_AN_ORG },
    );
    for (const [method, read] of Object.entries(named)) {
      expect(
        [...new Set(read.filter((one) => one.includes('.')).map((one) => one.split(' ')[0]))].sort(),
        method,
      ).toEqual(fields);
      expect(
        read.filter((one) => one.includes('NOT')),
        method,
      ).toEqual([]);
    }
  });

  it('leaves a warning for a name after it that no object has, and loses nothing of the method', () => {
    const gone = (path: string): string => `void go(Task one) { String kept = one.Subject; String gone = ${path}; }`;
    const paths = ['one.Who.Owner.Gloss__c', 'one.Who.Owner.Gloss__r.Name', 'one.Who.Owner.Profile.Gloss__c'];
    for (const path of paths) {
      for (const given of [{ descriptions: OF_AN_ORG }, { model: true }]) {
        const { go = [] } = readsOf([gone(path)], given);
        expect(go, path).toContain('task.whoid confirmed');
        expect(
          go.filter((one) => one.startsWith('PATH_NOT_FOLLOWED')),
          path,
        ).toHaveLength(1);
        expect(go.join(), path).not.toContain('FAILED');
      }
    }
  });

  it('keeps the names after one that an object can have unseen, or whose end is not known, in the warning', () => {
    expect(
      readsOf(
        [
          'void unseen(Swatch__c one) { String text = one.Of__r.Hue__r.Coat__c; }',
          'void open(Tile__c one) { String text = one.Of__r.Hue__r.Coat__c; }',
        ],
        {
          descriptions: [
            described('Swatch__c', field('Of__c', 'reference', ['Contact', 'Tint__c'], 'Of__r')),
            described('Tile__c', field('Of__c', 'reference', ['Contact', 'Lead'], 'Of__r')),
            described('Contact', field('Hue__c', 'reference', ['Hue__c'], 'Hue__r')),
            described('Lead', field('Hue__c', 'reference', [], 'Hue__r')),
            described('Hue__c', field('Coat__c')),
          ],
        },
      ),
    ).toEqual({
      unseen: [
        'swatch__c.of__c confirmed',
        'contact.hue__c possible',
        'hue__c.coat__c possible',
        'PATH_NOT_FOLLOWED ["Of__r",["Hue__r","Coat__c"]]',
      ],
      open: [
        'tile__c.of__c confirmed',
        'contact.hue__c possible',
        'lead.hue__c possible',
        'hue__c.coat__c possible',
        'PATH_NOT_FOLLOWED ["Hue__r",["Coat__c"]]',
      ],
    });
  });

  it('takes a record that is one of two for one of any object of either', () => {
    const both = ['contact.email possible', 'group.email possible', 'lead.email possible', 'user.email possible'];
    const read = readsOf(
      [
        "Object way(Case a, Task b, Boolean c) { SObject s = c ? a.Owner : b.Who; return s.get('Email'); }",
        "Object none(Case a, Task b) { return (a.Owner ?? b.Who).get('Email'); }",
        // Of the parameter nothing is known.
        "Object other(Case a, SObject b, Boolean c) { SObject s = c ? a.Owner : b; return s.get('Email'); }",
      ],
      { descriptions: OF_AN_ORG.map((one) => (['Contact', 'Lead'].includes(one.name) ? withEmail(one) : one)) },
    );
    expect(read['way']?.filter((one) => one.includes('.email')).sort()).toEqual(both);
    expect(read['none']?.filter((one) => one.includes('.email')).sort()).toEqual(both);
    expect(read['other']?.filter((one) => one.includes('mail'))).toEqual([
      'group.email possible',
      'user.email possible',
      'PATH_NOT_FOLLOWED [null,["Email"]]',
    ]);
  });

  it('reads the other of two records as it is, whichever comes first', () => {
    const descriptions = [
      ...OF_AN_ORG.map((one) => (one.name === 'Contact' ? withEmail(one) : one)),
      described('Account', field('Email')),
    ];
    const emails = (members: string[], kind: 'reads' | 'writes' = 'reads'): Record<string, string[]> =>
      Object.fromEntries(
        Object.entries(readsOf(members, { descriptions, kind })).map(([method, read]) => [
          method,
          read.filter((one) => one.includes('.email') || one.includes('NOT')).sort(),
        ]),
      );
    const owner = ['group.email possible', 'user.email possible'];
    expect(
      emails([
        "Object first(Case a, Boolean b) { return (b ? a.Owner : a.Contact).get('Email'); }",
        "Object last(Case a, Boolean b) { return (b ? a.Contact : a.Owner).get('Email'); }",
        "Object none(Case a, Account b) { return (a.Owner ?? b).get('Email'); }",
        `Object three(Case a, Account b, Integer c) {
           SObject s = c == 1 ? (c == 2 ? b : a.Contact) : a.Owner;
           return s.get('Email');
         }`,
      ]),
    ).toEqual({
      first: ['contact.email probable', ...owner],
      last: ['contact.email probable', ...owner],
      none: ['account.email probable', ...owner],
      three: ['account.email probable', 'contact.email probable', ...owner],
    });
    expect(
      emails(
        [
          `void put(Case a, Boolean b) {
             SObject s = b ? a.Owner : new Account();
             s.put('Email', 'text');
           }`,
        ],
        'writes',
      ),
    ).toEqual({ put: ['account.email probable', ...owner] });
    // What a call gives for the record of the parameter stays with the call.
    const { call = [], given = [] } = emails([
      `void given(Boolean a, SObject b, Case c) {
         SObject s = a ? b : c.Owner;
         Object text = s.get('Email');
       }`,
      'void call(Contact one, Case two) { given(true, one, two); }',
    ]);
    expect(call).toContain('contact.email probable');
    expect(given).toEqual(owner);
  });

  it('takes a name that only one of two records can have for one of that record', () => {
    const descriptions = [
      ...OF_AN_ORG.filter((one) => one.name !== 'Contact'),
      described('Contact', field('LeadSource')),
      described('Account', field('Rating')),
    ];
    const two = '(is ? one.Owner : two)';
    const { user, both, account, none, relationship, dot, call, given } = readsOf(
      [
        `Object user(Case one, Account two, Boolean is) { return ${two}.get('Email'); }`,
        `Object both(Case one, Account two, Boolean is) { return ${two}.get('Name'); }`,
        `Object account(Case one, Account two, Boolean is) { return ${two}.get('Rating'); }`,
        `Object none(Case one, Account two, Boolean is) { return ${two}.get('Gloss__c'); }`,
        `Object relationship(Case one, Account two, Boolean is) { return ${two}.getSObject('Profile'); }`,
        "Object dot(Case one, Boolean is) { return (is ? one.Owner : one.Contact).get('LeadSource'); }",
        "Object given(Case one, SObject two, Boolean is) { return (is ? one.Owner : two).get('Email'); }",
        'Object call(Case one, Contact two) { return given(one, two, true); }',
      ],
      { descriptions },
    );
    expect(user).toEqual(['case.ownerid confirmed', 'group.email possible', 'user.email possible']);
    expect(both).toEqual([
      'case.ownerid confirmed',
      'account.name probable',
      'group.name possible',
      'user.name possible',
    ]);
    expect(account).toEqual(['case.ownerid confirmed', 'account.rating probable']);
    expect(none?.map((one) => one.split(' ')[0])).toEqual([
      'case.ownerid',
      'no',
      'PATH_NOT_FOLLOWED',
      'FIELD_NOT_DESCRIBED',
    ]);
    expect(relationship).toEqual(['case.ownerid confirmed', 'user.profileid probable']);
    expect(dot).toEqual(['case.ownerid confirmed', 'case.contactid confirmed', 'contact.leadsource probable']);
    expect(given).toContain('user.email possible');
    expect(call).toBeUndefined();
  });

  it('takes a relationship that a text names for the lookup behind it, of each of two records that has one', () => {
    const created = field('CreatedById', 'reference', ['User'], 'CreatedBy');
    const given = ['Swatch__c', 'User', 'Group', 'Case'].map((name): ObjectDescription =>
      name === 'Case'
        ? described(name, OWNER)
        : { ...described(name, created), childRelationships: name === 'Swatch__c' ? [NOTES] : [] },
    );
    const descriptions = [...given, ...OF_AN_ORG.filter(({ name }) => name === 'Task')];
    const { go } = readsOf(
      [
        "void use(Case one, SObject two, Boolean is) { SObject it = is ? two : one.Owner; it.getSObject('CreatedBy'); }",
        'void go(Case one, Swatch__c two) { use(one, two, true); }',
      ],
      { descriptions },
    );
    expect(go).toEqual(['swatch__c.createdbyid probable']);
    const { notes } = readsOf(
      [
        "void notes(Task one, Swatch__c two, Boolean is) { SObject it = is ? two : one.What; it.getSObjects('Notes'); }",
      ],
      { descriptions, kind: 'references' },
    );
    expect(notes).toEqual(['note.parentid probable', 'PATH_NOT_FOLLOWED ["What",["Notes"]]']);
  });

  it('keeps the names after one that a record behind a condition can have unseen in the warning', () => {
    const { first, last } = readsOf(
      [
        'void first(Case one, Swatch__c two, Boolean is) { String text = (is ? one.Owner : two.Of__r).Profile.Name; }',
        'void last(Case one, Swatch__c two, Boolean is) { String text = (is ? two.Of__r : one.Owner).Profile.Name; }',
      ],
      { descriptions: OF_AN_ORG },
    );
    for (const read of [first, last]) {
      expect(read).toContain('profile.name probable');
      expect(read).toContain('PATH_NOT_FOLLOWED ["Of__r",["Profile","Name"]]');
    }
  });

  it('keeps a reference to a name that nothing holds, where the org knows a child relationship of it', () => {
    const { notes = [] } = readsOf(['void notes(Case one) { Object text = one.Source__r.Notes; }'], {
      descriptions: [
        described('Case', field('Source__c', 'reference', ['Contact', 'Lead'], 'Source__r')),
        { ...described('Contact', field('Notes')), childRelationships: [NOTES] },
        described('Lead'),
        described('Note'),
      ],
    });
    expect(notes.join()).not.toContain('FAILED');
    expect(notes[0]).toBe('case.source__c confirmed');
  });

  it('writes the field of each object that code puts a value in', () => {
    expect(
      readsOf(
        [
          "void put(Case one) { one.Owner.put('Email', 'text'); }",
          "void apart(Case one) { SObject owner = one.Owner; owner.put('Email', 'text'); }",
        ],
        { descriptions: OF_AN_ORG, kind: 'writes' },
      ),
    ).toEqual({
      put: ['group.email possible', 'user.email possible'],
      apart: ['group.email possible', 'user.email possible'],
    });
  });

  it('takes the type of the record for no field, and that of a record behind it for one', () => {
    const paths = {
      descriptions: [
        ...OF_AN_ORG.filter((one) => one.name !== 'Contact'),
        described(
          'Contact',
          field('OwnerId', 'reference', ['Group', 'User'], 'Owner'),
          field('AccountId', 'reference', ['Account'], 'Account'),
        ),
        described('Account', field('Type')),
      ],
    };
    expect(
      readsOf(
        [
          'void owner(Task one) { String text = one.Who.Owner.Type; }',
          'void account(Task one) { String text = one.Who.Account.Type; }',
        ],
        paths,
      ),
    ).toEqual({
      owner: ['task.whoid confirmed', 'contact.ownerid possible', 'lead.ownerid possible'],
      account: ['task.whoid confirmed', 'contact.accountid probable', 'account.type probable'],
    });
    // The owner of a contact is a user alone, and that of a lead a user or a queue: neither has a field `Type` here.
    // And of a lookup of which nothing says where it leads, the name after it is not followed.
    expect(
      readsOf(
        [
          'void owner(Task one) { String text = one.Who.Owner.Type; }',
          'void open(Tile__c one) { String text = one.Of__r.Hue__r.Type; }',
          "Object two(EmailTemplate one, Case two, Boolean is) { return (is ? one.Folder : two.Owner).get('Type'); }",
        ],
        {
          descriptions: [
            ...OF_AN_ORG,
            described('Tile__c', field('Of__c', 'reference', ['Swatch__c', 'Tint__c'], 'Of__r')),
            described('Tint__c', field('Hue__c', 'reference', [], 'Hue__r')),
            described('EmailTemplate', field('FolderId', 'reference', ['Folder', 'User'], 'Folder')),
            described('Folder', field('Type')),
          ],
        },
      ),
    ).toEqual({
      owner: ['task.whoid confirmed', 'contact.ownerid possible', 'lead.ownerid possible'],
      open: ['tile__c.of__c confirmed', 'tint__c.hue__c probable', 'PATH_NOT_FOLLOWED ["Hue__r",["Type"]]'],
      two: ['emailtemplate.folderid confirmed', 'case.ownerid confirmed', 'folder.type probable'],
    });
    // The owner of a record of a custom object is a user or a queue too, which no model says.
    expect(
      readsOf(
        [
          "List<Swatch__c> soql() { return [SELECT Owner.Name FROM Swatch__c WHERE Owner.Type = 'User']; }",
          "Object get(Case one) { return one.Owner.get('Type'); }",
          // Whether this is the field of the folder was not verified.
          "List<EmailTemplate> folder() { return [SELECT Id FROM EmailTemplate WHERE Folder.Type = 'Email']; }",
        ],
        { model: true },
      ),
    ).toEqual({
      soql: ['no Owner probable', 'user.name confirmed', 'no Swatch__c probable', 'no Owner probable'],
      get: ['case.ownerid confirmed'],
      folder: ['emailtemplate probable', 'emailtemplate.folderid confirmed', 'folder.type probable'],
    });
  });

  it('reads up to ten objects', () => {
    const names = Array.from({ length: 10 }, (_, at) => `Tile_${String(at)}__c`);
    const { any = [] } = readsOf(['void any(Swatch__c one) { String text = one.Of__r.Name; }'], {
      descriptions: [
        described('Swatch__c', field('Of__c', 'reference', names, 'Of__r')),
        ...names.map((name) => described(name)),
      ],
    });
    expect(any).toEqual(['swatch__c.of__c confirmed', ...names.map((name) => `${name.toLowerCase()}.name possible`)]);
  });

  it('takes the objects of the model of the standard objects where no org described them', () => {
    expect(
      readsOf(
        [
          'void who(Task one) { String text = one.Who.LeadSource; }',
          'void what(Task one) { String text = one.What.Name; }',
          // The short lists take the owner for a user, as before.
          'void owner(Case one) { String text = one.Owner.Name; }',
          "void kind(Case one) { Boolean isQueue = one.Owner.Type == 'Queue'; }",
        ],
        { model: true },
      ),
    ).toEqual({
      who: ['task.whoid confirmed', 'contact.leadsource possible', 'lead.leadsource possible'],
      what: ['task.whatid confirmed', 'PATH_NOT_FOLLOWED ["What",["Name"]]'],
      owner: ['case.ownerid confirmed', 'user.name probable'],
      kind: ['case.ownerid confirmed'],
    });
  });
});
