/**
 * What Apex reads after a relationship that leads to records of several objects, as `Owner.Name` of a case, whose owner
 * is a user or a queue (decision record 0259). Each class is written here, and the objects are those of Salesforce.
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
  described('Group', field('Email')),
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

/** What the methods of a class refer to, with the tier, and what they do not follow, by the name of the method. */
function readsOf(
  members: readonly string[],
  given: { readonly descriptions?: readonly ObjectDescription[]; readonly model?: boolean },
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
      if (kind !== 'reads') continue;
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
