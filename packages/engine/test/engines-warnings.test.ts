/**
 * Which warnings of an analysis can bear on an impact answer (decision record 0074), from the keys of a walk alone.
 */
import { describe, expect, it } from 'vitest';
import { buildKey, type ComponentKey } from '../src/core/keys.ts';
import { hiddenCodeOf, warningsThatBear, type WalkedFrom } from '../src/engines/warnings.ts';
import { MOST_NAMES_SHOWN } from '../src/extraction/raw-references.ts';
import type { AnalysisWarning } from '../src/store/snapshots.ts';

const key = (type: string, fullName: string): ComponentKey => buildKey({ type, fullName });
const WEIGHT = key('CustomField', 'Parcel__c.Weight__c');
const HEAVY = key('CustomField', 'Parcel__c.Heavy__c');
const PARCEL = key('CustomObject', 'Parcel__c');
const FLOW = key('Flow', 'Ship');
const ELEMENT = key('Flow', 'Ship#element:Check');
const OTHER = key('Flow', 'Other#element:Read');
const KIND = key('RecordType', 'Parcel__c.Fragile');
const CLASS = key('ApexClass', 'Shipper');
const METHOD = buildKey({ type: 'ApexClass', fullName: 'Shipper', subs: [{ kind: 'method', name: 'ship()' }] });
const LABEL = key('CustomLabel', 'Ship_Now');

const walked = (start: ComponentKey[], results: ComponentKey[] = [], through: ComponentKey[] = []): WalkedFrom => ({
  start,
  through,
  results: results.map((one) => ({ key: one })),
});
const path = (
  componentKey: ComponentKey | null,
  notFollowed: string[] | null,
  endsAt: AnalysisWarning['endsAt'] = 'field',
): AnalysisWarning => ({ code: 'PATH_NOT_FOLLOWED', componentKey, notFollowed, endsAt });
const other = (componentKey: ComponentKey | null): AnalysisWarning => ({
  code: 'FORMULA_NOT_READ',
  componentKey,
  notFollowed: null,
  endsAt: null,
});
/** A pair Salesforce reports from a type an answer counts as not analysed, which the analysis lacks. */
const missed = (from: ComponentKey, to: ComponentKey): AnalysisWarning => ({
  code: 'REFERENCE_MISSED',
  componentKey: from,
  notFollowed: null,
  endsAt: null,
  missedTo: to,
});
/** A component the org did not list, which Salesforce reports to refer to a component of the snapshot. */
const notListed = (name: string, to: ComponentKey | null): AnalysisWarning => ({
  code: 'NOT_LISTED',
  componentKey: null,
  notFollowed: null,
  endsAt: null,
  ...(to === null ? {} : { missedTo: to }),
  notListed: { type: 'EmailTemplate', name },
});
/** That Salesforce may report more components of a type that the org did not list than the reading holds. */
const moreNotListed: AnalysisWarning = {
  code: 'NOT_LISTED',
  componentKey: null,
  notFollowed: null,
  endsAt: null,
  notListed: { type: 'EmailTemplate', name: null },
};

describe('the warnings that bear on what a component refers to', () => {
  it('are those of what the walk went from: the start, what it contains, the results and the elements of flows', () => {
    const warnings = [other(WEIGHT), path(HEAVY, ['Width__c']), other(ELEMENT), other(OTHER), path(PARCEL, [])];
    expect(warningsThatBear(warnings, walked([HEAVY]), 'outgoing')).toEqual([warnings[1]]);
    expect(warningsThatBear(warnings, walked([HEAVY], [WEIGHT]), 'outgoing')).toEqual([warnings[0], warnings[1]]);
    expect(warningsThatBear(warnings, walked([PARCEL, HEAVY]), 'outgoing')).toEqual([warnings[1], warnings[4]]);
    expect(warningsThatBear(warnings, walked([WEIGHT], [FLOW], [ELEMENT]), 'outgoing')).toEqual([
      warnings[0],
      warnings[2],
    ]);
  });

  it('take a pair the analysis missed where the walk went from its component, also from a member of it', () => {
    const warning = missed(CLASS, LABEL);
    expect(warningsThatBear([warning], walked([CLASS]), 'outgoing')).toEqual([warning]);
    expect(warningsThatBear([warning], walked([METHOD]), 'outgoing')).toEqual([warning]);
    expect(warningsThatBear([warning], walked([FLOW], [METHOD]), 'outgoing')).toEqual([warning]);
    expect(warningsThatBear([warning], walked([LABEL]), 'outgoing')).toEqual([]);
  });

  it('take a warning about no component for every answer, and none where there is no warning', () => {
    const file = other(null);
    expect(warningsThatBear([file], walked([HEAVY]), 'outgoing')).toEqual([file]);
    expect(warningsThatBear([file], walked([HEAVY]), 'incoming')).toEqual([file]);
    expect(warningsThatBear([], walked([HEAVY]), 'incoming')).toEqual([]);
  });

  it('never take a component the org did not list: no walk goes from what the snapshot does not hold', () => {
    // It is about no component of the snapshot, and still it is not for every answer (decision record 0226).
    const warnings = [notListed('Receipt_Note', WEIGHT), notListed('Reminder_Note', null), moreNotListed];
    expect(warningsThatBear(warnings, walked([WEIGHT]), 'outgoing')).toEqual([]);
    expect(warningsThatBear(warnings, walked([FLOW], [WEIGHT], [ELEMENT]), 'outgoing')).toEqual([]);
    const file = other(null);
    expect(warningsThatBear([...warnings, file], walked([WEIGHT]), 'outgoing')).toEqual([file]);
  });
});

describe('the warnings that bear on what refers to a component', () => {
  it('leave out those of the start: what it names never refers to it', () => {
    const warnings = [other(HEAVY), path(HEAVY, ['Heavy__c']), other(FLOW)];
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual([warnings[2]]);
    // The flow of an element that is asked about is of the start. The path of Heavy__c ends in a field of its
    // own name, which the answer does not hold.
    expect(warningsThatBear(warnings, walked([ELEMENT, FLOW]), 'incoming')).toEqual([warnings[0]]);
  });

  it('take a pair the analysis missed only where the answer holds its target, or a part of it', () => {
    const toLabel = missed(CLASS, LABEL);
    const toParcel = missed(CLASS, PARCEL);
    expect(warningsThatBear([toLabel, toParcel], walked([LABEL]), 'incoming')).toEqual([toLabel]);
    expect(warningsThatBear([toLabel, toParcel], walked([WEIGHT], [FLOW]), 'incoming')).toEqual([]);
    expect(warningsThatBear([toLabel, toParcel], walked([PARCEL, WEIGHT]), 'incoming')).toEqual([toParcel]);
    // A row names whole components: a method of the class it names is of it.
    const toClass = missed(key('ApexPage', 'Ship'), CLASS);
    expect(warningsThatBear([toClass], walked([METHOD]), 'incoming')).toEqual([toClass]);
    // What the start names never refers to it.
    expect(warningsThatBear([toLabel], walked([CLASS, LABEL]), 'incoming')).toEqual([]);
  });

  it('take a component the org did not list only where the answer holds what it refers to, or a part of it', () => {
    const toWeight = notListed('Receipt_Note', WEIGHT);
    const toClass = notListed('Reminder_Note', CLASS);
    const toLabel = notListed('Glow_Note', LABEL);
    const warnings = [toWeight, toClass, toLabel];
    // The start is what it refers to: the snapshot holds nothing of it that could be of the start.
    expect(warningsThatBear(warnings, walked([WEIGHT]), 'incoming')).toEqual([toWeight]);
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual([]);
    // A result is what it refers to: then it refers to the start through that result.
    expect(warningsThatBear(warnings, walked([WEIGHT], [LABEL]), 'incoming')).toEqual([toWeight, toLabel]);
    // A row names whole components: a method of the class it names is of it.
    expect(warningsThatBear(warnings, walked([HEAVY], [METHOD]), 'incoming')).toEqual([toClass]);
    expect(warningsThatBear(warnings, walked([METHOD]), 'incoming')).toEqual([toClass]);
    // One that an analysis kept without what it refers to bears on nothing.
    expect(warningsThatBear([notListed('Lamp_Note', null)], walked([WEIGHT], [CLASS, LABEL]), 'incoming')).toEqual([]);
    // That Salesforce may report more of them than the reading holds bears on every answer: any of them can refer to
    // what it is about.
    expect(warningsThatBear([...warnings, moreNotListed], walked([HEAVY]), 'incoming')).toEqual([moreNotListed]);
    expect(warningsThatBear([moreNotListed], walked([WEIGHT], [FLOW], [ELEMENT]), 'incoming')).toEqual([moreNotListed]);
  });

  it('take every warning of another code, wherever it is', () => {
    const warnings: AnalysisWarning[] = [
      other(WEIGHT),
      other(OTHER),
      { code: 'RESOURCE_NOT_FOUND', componentKey: OTHER, notFollowed: null, endsAt: null },
      // Names on another code say nothing: only a path that was not followed keeps names of fields.
      { code: 'NAME_NOT_READ', componentKey: OTHER, notFollowed: ['Width__c'], endsAt: 'field' },
    ];
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual(warnings);
  });

  it('take a path that was not followed only where its names can be a field of the answer', () => {
    const width = path(OTHER, ['Width__c']);
    const weight = path(OTHER, ['Box__r', 'WEIGHT__C']);
    const parent = path(OTHER, ['Parcel__r']);
    const warnings = [width, weight, parent];
    expect(warningsThatBear(warnings, walked([WEIGHT]), 'incoming')).toEqual([weight]);
    // A result counts as the start does.
    expect(warningsThatBear(warnings, walked([HEAVY], [WEIGHT]), 'incoming')).toEqual([weight]);
    // A relationship is the field behind it: `Parcel__r` is `Parcel__c`.
    const lookup = key('CustomField', 'Box__c.Parcel__c');
    expect(warningsThatBear(warnings, walked([lookup]), 'incoming')).toEqual([parent]);
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual([]);
  });

  it('take a path that ends at an object where the answer holds one: the record an element writes', () => {
    const record = path(OTHER, ['Box__r'], 'object');
    const atOnce = path(OTHER, [], 'object');
    const field = path(OTHER, ['Width__c']);
    const warnings = [record, atOnce, field];
    expect(warningsThatBear(warnings, walked([HEAVY], [PARCEL]), 'incoming')).toEqual([record, atOnce]);
    expect(warningsThatBear(warnings, walked([PARCEL, HEAVY, WEIGHT]), 'incoming')).toEqual([record, atOnce]);
    // Without an object, such a path bears by its relationships alone: `Box__r` is the field `Box__c`.
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual([]);
    expect(warningsThatBear(warnings, walked([key('CustomField', 'Crate__c.Box__c')]), 'incoming')).toEqual([record]);
  });

  it('take the address of a request that is not known where the answer holds a named credential', () => {
    const SEND = key('ApexClass', 'Gateway#method:send()');
    const GATEWAY = key('NamedCredential', 'Billing_Gateway');
    const address = path(SEND, [], 'credential');
    const field = path(SEND, ['Width__c']);
    const warnings = [address, field];
    expect(warningsThatBear(warnings, walked([GATEWAY]), 'incoming')).toEqual([address]);
    // A named credential that is a result counts as the start does: it refers to the external credential asked about.
    expect(warningsThatBear(warnings, walked([key('ExternalCredential', 'Auth')], [GATEWAY]), 'incoming')).toEqual([
      address,
    ]);
    // An address names no object, no field and no external credential.
    expect(warningsThatBear(warnings, walked([PARCEL, HEAVY, KIND]), 'incoming')).toEqual([]);
    expect(warningsThatBear(warnings, walked([key('ExternalCredential', 'Auth')]), 'incoming')).toEqual([]);
    // The method that makes the request is never what refers to itself, and what it refers to holds its warnings.
    expect(warningsThatBear(warnings, walked([SEND, GATEWAY]), 'incoming')).toEqual([]);
    expect(warningsThatBear(warnings, walked([SEND]), 'outgoing')).toEqual(warnings);
  });

  it('take a path that says nothing of its end, as an analysis made before record 0074 wrote it, everywhere', () => {
    // Such an analysis kept no warning for a field of an element behind a record whose object is not known.
    const old = path(OTHER, ['Box__r'], null);
    expect(warningsThatBear([old], walked([HEAVY]), 'incoming')).toEqual([old]);
    expect(warningsThatBear([path(HEAVY, ['Box__r'], null)], walked([HEAVY]), 'incoming')).toEqual([]);
  });

  it('take a path through RecordType where the answer holds a record type, which a flow can compare with', () => {
    const warnings = [path(OTHER, ['Box__r', 'RecordType', 'DeveloperName']), path(OTHER, ['Box__r', 'Weight__c'])];
    expect(warningsThatBear(warnings, walked([KIND]), 'incoming')).toEqual([warnings[0]]);
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual([]);
  });

  it('take a path that was not followed where its names were cut or not kept', () => {
    const many = Array.from({ length: MOST_NAMES_SHOWN }, (_, index) => `Step${String(index)}__r`);
    const warnings = [path(OTHER, many), path(OTHER, many.slice(1)), path(OTHER, null)];
    expect(warningsThatBear(warnings, walked([HEAVY]), 'incoming')).toEqual([warnings[0], warnings[2]]);
  });

  it('keep the order and the objects they were given', () => {
    const first = path(OTHER, ['Weight__c']);
    const second = other(WEIGHT);
    const kept = warningsThatBear([first, second], walked([WEIGHT]), 'incoming');
    expect(kept).toEqual([first]);
    expect(kept[0]).toBe(first);
  });
});

describe('the components whose code Salesforce hides', () => {
  it('are counted once each, per type and sorted by it', () => {
    expect(
      hiddenCodeOf(['Flow:sluice', 'ApexClass:ferry', null, 'ApexClass:barge', 'ApexClass:ferry', 'Flow:sluice']),
    ).toEqual([
      { type: 'ApexClass', components: 2 },
      { type: 'Flow', components: 1 },
    ]);
    expect(hiddenCodeOf([])).toEqual([]);
  });
});
