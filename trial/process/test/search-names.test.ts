/** The search for names of a private project: which forms of a made-up name it finds, and what it leaves to a person. */
import { describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { namesOf, searchFor } from '../src/search-names.ts';

const components = new Map(
  [
    'CustomObject:Price_Query__c',
    'CustomObject:Lantern__c',
    'CustomObject:acme__Fee_Notice__c',
    'CustomField:Case.Fog_Toll__c',
    'CustomField:Case.Status',
    'CustomObject:Case',
    'ApexClass:ZORBService',
    'ApexClass:Zorblaxer',
    'LightningComponentBundle:waiverDesk',
    'Layout:Lantern__c-Waiver Desk Layout',
    'Flow:A_B',
    'Flow:No',
  ].map((key) => [key, { key: key as ComponentKey, name: key.slice(key.indexOf(':') + 1), path: 'a' }]),
);
const search = searchFor(namesOf({ components }));
const places = (line: string): string[] => [...new Set(search(line).names)];
const words = (line: string): string[] => [...new Set(search(line).words)];

describe('the search for the names of a project', () => {
  it.each([
    [
      'Price_Query__c',
      ['price_query__c', 'Price_Queries__r', 'priceQueries', 'a.PriceQueryHandler', 'xpricequeryline'],
    ],
    ['Lantern__c', ['lantern__c.object', 'SELECT Id FROM Lanterns__r', 'Lantern__Share', 'c.Lantern__mdt']],
    ['acme__Fee_Notice__c', ['acme__Fee_Notice__c', 'Fee_Notice__c', 'feeNotices', 'fee-notice']],
    ['Fog_Toll__c', ['Fog_Toll__c', 'Fog_Toll', 'fogToll', 'Fog_Tolls__r', 'FogTollHandler', 'fogtoll']],
    ['ZORBService', ['ZORBService', 'ZORBService.go()', 'zorbService', 'ZORB_Service_Test', 'zorbservice']],
    [
      'waiverDesk',
      ['c__waiverDesk', '/lightning/cmp/c__waiverDesk?x=1', '.card__waiverDesk', '<c-waiver-desk>', 'c:waiverDesk'],
    ],
    ['Waiver Desk Layout', ['Waiver_Desk_Layout', 'the Waiver Desk Layout of it']],
  ])('finds %s in every form of code', (name, lines) => {
    for (const line of lines) expect([line, places(line)]).toEqual([line, expect.arrayContaining([name])]);
  });

  it('leaves a word of any text to a person, and says which', () => {
    const text = 'A price query of the lantern at the waiver desk, or Zorblaxer and a b';
    expect(places(text)).toEqual([]);
    expect(words(text).sort()).toEqual(['Lantern__c', 'Price_Query__c', 'Zorblaxer', 'waiverDesk']);
  });

  it('finds no name of Salesforce, and none where only parts of names stand', () => {
    const text = 'Case.Status = CaseId, price, query(fog), theToll, noticeOf(desk), no';
    expect([places(text), words(text)]).toEqual([[], []]);
  });
});
