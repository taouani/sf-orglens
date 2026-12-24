/**
 * How the text of `orglens show` says the conditions, the assignments and the values of flows and of workflow rules
 * (decision record 0243), and what the tables of a flow say of the forms the fixture project does not have.
 */
import { describe, expect, it } from 'vitest';
import type { JsonValue, ShownAttributes, ShownItem } from '@sf-orglens/engine';
import type { Column } from '../src/show-columns.ts';
import { FLOW_COLUMNS, WORKFLOW_COLUMNS } from '../src/show-flow.ts';
import { conditionsText, shownValue } from '../src/show-values.ts';

describe('a value as text', () => {
  it.each<[JsonValue, string]>([
    [{ stringValue: 'Draft' }, '"Draft"'],
    [{ stringValue: '' }, '""'],
    [{ stringValue: null }, 'null'],
    [{ elementReference: 'varRate.Id' }, 'varRate.Id'],
    [{ booleanValue: true }, 'true'],
    [{ formulaExpression: 'A + 1', formulaDataType: 'Number' }, 'formulaExpression A + 1, formulaDataType Number'],
    [{ field: 'A__c', operator: 'EqualTo', value: { stringValue: 'x' } }, 'A__c = "x"'],
    [{ leftValueReference: 'a', operator: 'GreaterThanOrEqualTo', rightValue: { numberValue: '1.0' } }, 'a >= 1.0'],
    [{ leftValueReference: 'a', operator: 'StartsWith', rightValue: { stringValue: 'b' } }, 'a starts with "b"'],
    [{ leftValueReference: 'a', operator: 'IsNull', rightValue: { booleanValue: true } }, 'a is null'],
    [{ leftValueReference: 'a', operator: 'IsNull', rightValue: { booleanValue: false } }, 'a is not null'],
    [{ leftValueReference: 'a', operator: 'WasSet', rightValue: { booleanValue: false } }, 'a was not set'],
    [{ leftValueReference: 'a', operator: 'IsNull', rightValue: { elementReference: 'b' } }, 'a is null b'],
    [{ leftValueReference: 'a', operator: 'IsToday' }, 'a is today'],
    // What a phrase does not say follows it.
    [
      { leftValueReference: 'a', operator: 'EqualTo', rightValue: { stringValue: 'b' }, conditionType: 'T' },
      'a = "b" (conditionType T)',
    ],
    [{ assignToReference: 'n', operator: 'Add', value: { numberValue: '1.0' } }, 'n += 1.0'],
    [{ assignToReference: 'n', operator: 'RemoveFirst', value: { stringValue: 'x' } }, 'n remove first "x"'],
    [{ name: 'ids', value: { elementReference: 'varId' } }, 'ids = varId'],
    [{ assignToReference: 'varRate', field: 'Rate__c' }, 'Rate__c into varRate'],
    [{ assignToReference: 'varOut', name: 'out' }, 'out into varOut'],
    [{ field: 'A__c', operation: 'notEqual', value: 'x' }, 'A__c != "x"'],
    [{ field: 'A__c', operation: 'equals', valueField: 'B__c' }, 'A__c = B__c'],
    [{ name: 'Follow_Up', type: 'Task' }, 'name Follow_Up, type Task'],
    [
      {
        name: 'One',
        conditionLogic: 'or',
        conditions: [
          { leftValueReference: 'a', operator: 'EqualTo', rightValue: { elementReference: 'b' } },
          { leftValueReference: 'c', operator: 'LessThan', rightValue: { elementReference: 'd' } },
        ],
      },
      'name One, conditions a = b or c < d',
    ],
    [[{ a: 1 }, { b: 'x' }], 'a 1; b x'],
    [['a', 'b'], 'a, b'],
  ])('%j', (value, text) => {
    expect(shownValue(value)).toBe(text);
  });

  it('says how conditions go together', () => {
    const same = (field: string): JsonValue => ({ field, operator: 'EqualTo', value: { stringValue: 'x' } });
    const three = [same('A'), same('B'), same('C')];
    expect(conditionsText(three.slice(0, 1), '1')).toBe('A = "x"');
    expect(conditionsText(three.slice(0, 1), 'NOT(1)')).toBe('NOT(1), where 1 is A = "x"');
    expect(conditionsText(three.slice(0, 1), 'and')).toBe('A = "x"');
    expect(conditionsText(three, 'AND')).toBe('A = "x" and B = "x" and C = "x"');
    expect(conditionsText(three, null)).toBe('A = "x" and B = "x" and C = "x"');
    expect(conditionsText(three, '1 AND (2 OR 3)')).toBe(
      '1 AND (2 OR 3), where 1 is A = "x", 2 is B = "x", 3 is C = "x"',
    );
    expect(conditionsText([], 'and')).toBe('');
  });
});

describe('the tables of flows and workflow rules', () => {
  const item = (attributes: ShownAttributes): ShownItem => ({ key: null, name: 'Kiosk', line: 1, attributes });
  const cell = (columns: readonly Column[] | undefined, header: string, attributes: ShownAttributes): string =>
    columns?.find((column) => column.header === header)?.cell(item(attributes)) ?? '?';
  const details = (attributes: ShownAttributes): string => cell(FLOW_COLUMNS['flowElements'], 'DETAILS', attributes);

  it('say each way out of an element', () => {
    const way = (kind: string, to: string | null, label: string | null = null, name: string | null = null) => ({
      way: kind,
      name,
      label,
      to,
    });
    const next = (...ways: JsonValue[]): string => cell(FLOW_COLUMNS['flowElements'], 'NEXT', { next: ways });
    expect(next()).toBe('(ends)');
    expect(next(way('next', 'Crate'))).toBe('-> Crate');
    expect(
      next(
        way('outcome', 'Crate', 'Is Open', 'Is_Open'),
        way('path', 'Crate', null, 'left'),
        way('event', null, 'The bell'),
        way('each', 'Crate'),
        way('after-last', 'Shelf'),
        way('timeout', 'Shelf'),
        way('otherwise', 'Shelf', 'Default Outcome'),
        way('otherwise', null, 'Else'),
        way('fault', 'Shelf'),
      ).split('\n'),
    ).toEqual([
      'Is Open -> Crate',
      'path left -> Crate',
      'on The bell (ends)',
      'for each -> Crate',
      'after the last -> Shelf',
      'on a timeout -> Shelf',
      'otherwise -> Shelf',
      'otherwise (Else) (ends)',
      'on a fault -> Shelf',
    ]);
  });

  it('say the main facts of an element, a line each, and leave out what says nothing', () => {
    const long = 'x'.repeat(200);
    const text = details({
      kind: 'lookup',
      label: 'Kiosk',
      description: 'left out',
      reached: true,
      object: 'Crate__c',
      filters: [
        {
          field: 'Id',
          operator: 'EqualTo',
          value: { elementReference: long },
          processMetadataValues: [{ name: 'a', value: { stringValue: 'b' } }],
        },
      ],
      filterLogic: 'and',
      sortField: 'Name',
      sortOrder: 'Asc',
      limit: { numberValue: '5.0' },
      storeOutputAutomatically: true,
      isAsync: false,
      surprise: { odd: 'new' },
    });
    expect(text.split('\n')).toEqual([
      'Crate__c',
      `where Id = ${long.slice(0, 106)}...`,
      'sorted by Name Asc',
      'at most 5.0',
      'surprise odd new',
    ]);
    expect(details({ kind: 'loop', collectionReference: 'all', iterationOrder: 'Asc' })).toBe('over all');
    expect(details({ kind: 'loop', collectionReference: 'all', iterationOrder: 'Desc' })).toBe(
      'over all\nfrom the last to the first',
    );
    expect(details({ kind: 'custom-error', customErrorMessages: [{ errorMessage: 'No.', isFieldError: false }] })).toBe(
      'says No.',
    );
    expect(details({ kind: 'screen', fields: [{ name: 'A' }, { extensionName: 'c:b' }, {}] })).toBe('shows A, c:b, ?');
  });

  it('say when a path of a start runs', () => {
    const path = (more: ShownAttributes): string => details({ scheduledPaths: [{ name: 'Later', ...more }] });
    expect(path({ label: 'Soon', offsetNumber: '3', offsetUnit: 'Days', recordField: 'Due__c' })).toBe(
      'Soon runs 3 Days after Due__c',
    );
    expect(path({ offsetNumber: '-1', offsetUnit: 'Hours' })).toBe('Later runs 1 Hours before the flow starts');
    expect(path({ pathType: 'AsyncAfterCommit' })).toBe('Later runs AsyncAfterCommit');
  });

  it('say the type and the use of a variable, and what a choice shows', () => {
    const variables = FLOW_COLUMNS['variables'];
    expect(cell(variables, 'TYPE', { dataType: 'SObject', objectType: 'Crate__c', isCollection: true })).toBe(
      'Crate__c[]',
    );
    expect(cell(variables, 'TYPE', { dataType: 'Apex', apexClass: 'Shelf' })).toBe('Shelf');
    expect(cell(variables, 'USE', { isInput: true, isOutput: true })).toBe('input, output');
    const choices = FLOW_COLUMNS['choices'];
    expect(cell(choices, 'SHOWS', { choiceText: 'Yes' })).toBe('Yes');
    expect(cell(choices, 'SHOWS', { picklistObject: 'Crate__c', picklistField: 'Kind__c' })).toBe('Crate__c.Kind__c');
    expect(cell(choices, 'SHOWS', { collectionReference: 'all' })).toBe('all');
    expect(cell(choices, 'VALUE', { value: { stringValue: 'y' }, valueField: 'Id' })).toBe('"y"');
  });

  it('say what a rule starts and when, and what its actions do', () => {
    const rules = WORKFLOW_COLUMNS['rules'];
    const trigger = (timeLength: string, offsetFromField?: string): JsonValue => ({
      actions: [{ name: 'Crate', type: 'Alert' }],
      timeLength,
      workflowTimeTriggerUnit: 'Days',
      ...(offsetFromField === undefined ? {} : { offsetFromField }),
    });
    expect(
      cell(rules, 'ACTIONS', { actions: [], workflowTimeTriggers: [trigger('-2', 'Due__c'), trigger('1')] }).split(
        '\n',
      ),
    ).toEqual(['2 Days before Due__c:', 'Alert Crate', '1 Days after the rule starts:', 'Alert Crate']);
    expect(cell(WORKFLOW_COLUMNS['fieldUpdates'], 'VALUE', { lookupValue: 'Clerks' })).toBe('Clerks');
    expect(cell(WORKFLOW_COLUMNS['fieldUpdates'], 'VALUE', { operation: 'Null' })).toBe('');
    expect(cell(WORKFLOW_COLUMNS['fieldUpdates'], 'FIELD', { targetObject: 'Shelf__c', field: 'Kind__c' })).toBe(
      'Shelf__c.Kind__c',
    );
    expect(cell(WORKFLOW_COLUMNS['tasks'], 'DUE', { dueDateOffset: '2' })).toBe('2 days after the rule starts');
    expect(cell(WORKFLOW_COLUMNS['tasks'], 'DUE', {})).toBe('');
  });
});
