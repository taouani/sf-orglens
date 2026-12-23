/**
 * A call that gives a method more names than are followed: the first of them are read, and the call says that there are
 * others (decision record 0233).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** `count` names that the code writes: `first`, names that nothing defines, and `last`. */
const itemsOf = (count: number, first = 'Red__c', last = 'Blue__c'): string => {
  const between = Array.from({ length: count - 2 }, (_, at) => `F${String(at)}__c`);
  return [first, ...between, last].map((name) => `'${name}'`).join(', ');
};
const listOf = (count: number, first?: string, last?: string): string =>
  `new List<String>{ ${itemsOf(count, first, last)} }`;

const MAP = 'Map<String, List<String>>';
const OF_LIST = 'private void ofList(Swatch__c s, List<String> names) { for (String name : names) s.get(name); }';
const OF_BOTH =
  'private void ofBoth(Swatch__c s, String start, List<String> names) { for (String name : names) s.get(start + name); }';

describe('a call that gives a method more names than are followed', () => {
  it('says that there are others, whatever holds the names', () => {
    expect(
      fieldsReadBy(reader, [
        OF_LIST,
        OF_BOTH,
        `private void ofMap(Swatch__c s, ${MAP} lists) { for (String name : lists.get('a')) s.get(name); }`,
        `private void ofKey(Swatch__c s, ${MAP} lists, String key) { for (String name : lists.get(key)) s.get(name); }`,
        'private void onward(Swatch__c s, List<String> names) { ofList(s, names); }',
        `void written(Swatch__c s) { ofList(s, ${listOf(20)}); }`,
        `void kept(Swatch__c s) { List<String> names = ${listOf(20)}; ofList(s, names); }`,
        `void inMap(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => ${listOf(20)} }; ofMap(s, lists); }`,
        `void byKey(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => ${listOf(20)} }; ofKey(s, lists, 'a'); }`,
        `void inParts(Swatch__c s) { ofBoth(s, 'Gre', ${listOf(20, 'en__c', 'y__c')}); }`,
        `void further(Swatch__c s) { onward(s, ${listOf(20)}); }`,
        // As many as are followed, and one more.
        `void enough(Swatch__c s) { ofList(s, ${listOf(16)}); }`,
        `void oneMore(Swatch__c s) { ofList(s, ${listOf(17)}); }`,
      ]),
    ).toEqual({
      written: [NOT_KNOWN, 'red'],
      kept: [NOT_KNOWN, 'red'],
      inmap: [NOT_KNOWN, 'red'],
      bykey: [NOT_KNOWN, 'red'],
      inparts: [NOT_KNOWN, 'green'],
      further: [NOT_KNOWN, 'red'],
      enough: ['blue', 'red'],
      onemore: [NOT_KNOWN, 'red'],
    });
  });

  it('says nothing of what a method between them gives, which says so itself', () => {
    expect(
      fieldsReadBy(reader, [
        OF_BOTH,
        `private void between(Swatch__c s, String start) { ofBoth(s, start, ${listOf(20, 'en__c', 'y__c')}); }`,
        "void any(Swatch__c s) { between(s, 'Gre'); }",
      ]),
    ).toEqual({ between: [NOT_KNOWN], any: ['green'] });
  });

  it('says so too where the names stand beside parameters of the caller, whose calls give those alone', () => {
    const params = Array.from({ length: 17 }, (_, at) => `p${String(at)}`);
    expect(
      fieldsReadBy(reader, [
        OF_LIST,
        `private void beside(Swatch__c s, String name) { ofList(s, new List<String>{ name, ${itemsOf(20)} }); }`,
        "void besides(Swatch__c s) { beside(s, 'Grey__c'); }",
        `private void alone(Swatch__c s, ${params.map((name) => `String ${name}`).join(', ')}) {`,
        `    ofList(s, new List<String>{ ${params.join(', ')} });`,
        '}',
        `void alones(Swatch__c s) { alone(s, ${itemsOf(17)}); }`,
      ]),
    ).toEqual({ beside: [NOT_KNOWN, 'red'], besides: ['grey'], alone: [NOT_KNOWN], alones: ['red'] });
  });

  it('gives the warning of what the method does with the names', () => {
    const analysis = analysisOf(reader, [
      "private void query(List<String> names) { for (String name : names) Database.query('SELECT Id FROM ' + name); }",
      'private void send(List<String> names) {',
      "    for (String name : names) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:' + name + '/a'); }",
      '}',
      `void queries() { query(${listOf(17)}); }`,
      `void sends() { send(${listOf(17, 'Low', 'High')}); }`,
    ]);
    expect(analysis.issues.filter(({ code }) => code === 'PATH_NOT_FOLLOWED').map(({ message }) => message)).toEqual([
      'classes/Sorter.cls, line 6: the object of the query is a text that is not known here, so the query was not ' +
        'followed.',
      'classes/Sorter.cls, line 7: the address of the request is a text that is not known here, so the named ' +
        'credential it can name was not followed.',
    ]);
  });
});
