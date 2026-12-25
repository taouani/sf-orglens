/**
 * How the text of `orglens show` says the conditions, the assignments and the values of flows and of workflow rules
 * (decision record 0243), and what the tables of a flow say of the forms the fixture project does not have.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import type { JsonValue, ShownAttributes, ShownItem } from '@sf-orglens/engine';
import type { Column } from '../src/show-columns.ts';
import { FLOW_COLUMNS, waysText, WORKFLOW_COLUMNS } from '../src/show-flow.ts';
import { conditionsText, LOGIC, shownValue } from '../src/show-values.ts';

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
    [{ leftValueReference: 'a', operator: 'IsNull', rightValue: { elementReference: 'b' } }, 'a is null = b'],
    [
      { leftValueReference: 'a', operator: 'IsNull', rightValue: { elementReference: '$GlobalConstant.True' } },
      'a is null',
    ],
    [
      { leftValueReference: 'a', operator: 'IsNull', rightValue: { elementReference: '$GlobalConstant.False' } },
      'a is not null',
    ],
    [{ leftValueReference: 'a', operator: 'IsNull', rightValue: { stringValue: 'x' } }, 'a is null = "x"'],
    [{ leftValueReference: 'a', operator: 'HasError', rightValue: { booleanValue: false } }, 'a has no error'],
    [{ leftValueReference: 'a', operator: 'HasNoValue', rightValue: { booleanValue: false } }, 'a has value'],
    [{ leftValueReference: 'a', operator: 'IsToday' }, 'a is today'],
    [
      { leftValueReference: 'a', operator: 'IsAfter', rightValue: { dateValue: '2026-01-31' } },
      'a is after 2026-01-31',
    ],
    // A comparison and an assignment without a value say so.
    [{ leftValueReference: 'a', operator: 'EqualTo' }, 'a = (no value)'],
    [{ leftValueReference: 'a', operator: 'IsAfter' }, 'a is after (no value)'],
    [{ assignToReference: 'n', operator: 'Assign' }, 'n = (no value)'],
    [{ field: 'A__c', operation: 'notEqual', value: '' }, 'A__c != ""'],
    [{ field: 'A__c', operation: 'equals' }, 'A__c = (no value)'],
    [{ name: 'ids', value: null }, 'ids = (no value)'],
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
      'name One, conditions [a = b or c < d]',
    ],
    // What holds more than a word stands in brackets, so that it shows where it ends.
    [
      { transformType: 'Map', inputs: [{ name: 'a', value: { stringValue: 'x' } }], last: 'z' },
      'transformType Map, inputs [a = "x"], last z',
    ],
    [{ outer: { inner: { deep: 'x' }, more: 1 }, names: ['a', 'b'] }, 'outer [inner [deep x], more 1], names a, b'],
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

  it('says how the conditions in a condition go together, in brackets', () => {
    const is = (name: string): JsonValue => ({
      leftValueReference: name,
      operator: 'EqualTo',
      rightValue: { stringValue: 'x' },
    });
    const group = (logic: string, ...conditions: JsonValue[]): JsonValue => ({
      conditionType: 'GROUP',
      conditionLogic: logic,
      conditions,
    });
    expect(conditionsText([group('or', is('a'), is('b')), is('c')], 'and')).toBe('(a = "x" or b = "x") and c = "x"');
    expect(conditionsText([group('and', is('a'), group('1 OR 2', is('b'), is('c')))], 'and')).toBe(
      '(a = "x" and (1 OR 2, where 1 is b = "x", 2 is c = "x"))',
    );
    // What a condition says beside this follows it.
    expect(conditionsText([{ conditionType: 'OTHER', conditions: [is('a')] }], 'and')).toBe(
      '(a = "x") (conditionType OTHER)',
    );
  });

  it.each([
    ['conditions', 'conditionLogic'],
    ['conditions', 'logicalOperator'],
    ['conditions', 'filterLogic'],
    ['criteriaItems', 'booleanFilter'],
    ['entryConditions', 'entryConditionLogic'],
    ['exitConditions', 'exitConditionLogic'],
    ['filters', 'filterLogic'],
  ])('says that one of its %s is enough, as %s has it', (list, logic) => {
    const all = ['a', 'b'].map((field) => ({ field, operator: 'EqualTo', value: { stringValue: 'x' } }));
    expect(shownValue({ [list]: all, [logic]: 'or', more: 'z' })).toBe(`${list} [a = "x" or b = "x"], more z`);
    // Without conditions, what says how they go together is a fact like any other.
    expect(shownValue({ [list]: [], [logic]: 'or' })).toBe(`${logic} or`);
  });

  it('says of filters and of conditions beside them how each go together', () => {
    const one = (field: string): JsonValue => ({ field, operator: 'EqualTo', value: { stringValue: 'x' } });
    const both = { conditions: [one('a'), one('b')], filters: [one('c'), one('d')] };
    expect(shownValue({ ...both, filterLogic: 'or' })).toBe(
      'conditions [a = "x" and b = "x"], filters [c = "x" or d = "x"]',
    );
    expect(shownValue({ ...both, conditionLogic: 'or', filterLogic: 'and' })).toBe(
      'conditions [a = "x" or b = "x"], filters [c = "x" and d = "x"]',
    );
  });
});

describe('what the text knows of the Metadata API', () => {
  const engine = createRequire(new URL('../../engine/package.json', import.meta.url));
  const library = createRequire(engine.resolve('@salesforce/source-deploy-retrieve'));
  const declared = readFileSync(library.resolve('@salesforce/types/metadata').replace(/\.js$/, '.d.ts'), 'utf8');
  /** The names that a type which is one of several names can be: `EqualTo`, `NotEqualTo`. */
  const namesOf = (type: string): string[] => {
    const [, names = ''] = new RegExp(`^export type ${type} = ('.*');$`, 'm').exec(declared) ?? [];
    return [...names.matchAll(/'(\w+)'/g)].map(([, name = '']) => name);
  };
  /** The names of the elements of flows and of workflow rules that a form fits, each once. */
  const elements = (form: RegExp): string[] => {
    const types = [...declared.matchAll(/^export type (?:Flow\w*|WorkflowRule) = [^{\n]*\{\n([\s\S]*?)\n\};$/gm)];
    const lines = types.flatMap(([, block = '']) => block.split('\n')).filter((line) => form.test(line));
    return [...new Set(lines.map((line) => line.replace(/^ *(\w+).*$/, '$1')))].sort();
  };

  it('is each operator', () => {
    const said = (operators: readonly string[]): Record<string, string> =>
      Object.fromEntries(
        operators.map((operator) => [
          operator,
          shownValue({ field: 'a', operator, value: { stringValue: 'x' } }).replace(/^a (.*) "x"$/, '$1'),
        ]),
      );
    expect(said(namesOf('FlowAssignmentOperator'))).toEqual({
      Add: '+=',
      AddAtStart: 'add at start',
      AddItem: 'add item',
      Assign: '=',
      AssignCount: 'assign count',
      None: 'none',
      RemoveAfterFirst: 'remove after first',
      RemoveAll: 'remove all',
      RemoveBeforeFirst: 'remove before first',
      RemoveFirst: 'remove first',
      RemovePosition: 'remove position',
      RemoveUncommon: 'remove uncommon',
      Subtract: '-=',
    });
    expect(said(namesOf('FilterOperation'))).toEqual({
      contains: 'contains',
      equals: '=',
      excludes: 'excludes',
      greaterOrEqual: '>=',
      greaterThan: '>',
      includes: 'includes',
      lessOrEqual: '<=',
      lessThan: '<',
      notContain: 'not contain',
      notEqual: '!=',
      startsWith: 'starts with',
      within: 'within',
    });
    const compared = said(namesOf('FlowComparisonOperator'));
    expect(compared).toMatchObject({
      Contains: 'contains',
      EndsWith: 'ends with',
      EqualTo: '=',
      GreaterThan: '>',
      GreaterThanOrEqualTo: '>=',
      In: 'in',
      IsAfter: 'is after',
      IsBefore: 'is before',
      IsOn: 'is on',
      LessThan: '<',
      LessThanOrEqualTo: '<=',
      NotEqualTo: '!=',
      NotIn: 'not in',
      StartsWith: 'starts with',
    });
    // An operator of a state says what it is held against as something more.
    expect(Object.values(compared).filter((text) => text.endsWith(' ='))).toEqual([
      'is null =',
      'is changed =',
      'was set =',
      'was selected =',
      'was visited =',
      'is blank =',
      'is empty =',
      'has error =',
      'has no value =',
      'has value =',
      'is anniversary of today =',
      'is not anniversary of today =',
      'is today =',
      'is tomorrow =',
      'is yesterday =',
      'is this month =',
      'is next month =',
      'is last month =',
    ]);
    expect(Object.keys(compared)).toEqual(expect.arrayContaining(namesOf('FlowRecordFilterOperator')));
  });

  it('is each element that says how conditions go together', () => {
    expect(elements(/: (?:FlowCondition|FlowRecordFilter|FilterItem)\[\];$/)).toEqual(Object.keys(LOGIC).sort());
    // The criteria of a filter say their options one by one, and this beside them.
    const known = ['complexConditionLogic', ...new Set(Object.values(LOGIC).flat())];
    expect(elements(/(?:Logic|logicalOperator|booleanFilter)\??: string;$/)).toEqual(known.sort());
  });
});

describe('the tables of flows and workflow rules', () => {
  const item = (attributes: ShownAttributes): ShownItem => ({ key: null, name: 'Kiosk', line: 1, attributes });
  const cell = (columns: readonly Column[] | undefined, header: string, attributes: ShownAttributes): string =>
    columns?.find((column) => column.header === header)?.cell(item(attributes), '') ?? '?';
  const details = (attributes: ShownAttributes): string => cell(FLOW_COLUMNS['flowElements'], 'DETAILS', attributes);

  it('say each way out of an element', () => {
    const way = (kind: string, to: string | null, label: string | null = null, name: string | null = null) => ({
      way: kind,
      name,
      label,
      to,
    });
    const next = (...ways: JsonValue[]): string => cell(FLOW_COLUMNS['flowElements'], 'NEXT', { next: ways });
    // An element for which the file names no way, such as a group, says nothing of one.
    expect(next()).toBe('');
    expect(next(way('next', null))).toBe('(ends)');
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
    // The table leaves the rest of a way to the answer about the element alone, which says it.
    const back = [{ ...way('next', 'Crate'), isGoTo: true }];
    expect(next(...back)).toBe('-> Crate');
    expect(waysText(back, true)).toBe('-> Crate (isGoTo yes)');
    // A label of two lines does not make a way of its own.
    expect(next(way('outcome', 'Crate', 'Is\n  Open'), way('otherwise', null))).toBe(
      'Is Open -> Crate\notherwise (ends)',
    );
    // A way whose target the file names in a form that is not understood does not end: it says what the file writes.
    const odd = { ...way('next', null), targetReference: { kind: 'odd', '(text)': 'Crate' } };
    expect(next(odd)).toBe('-> ? (targetReference [kind odd, (text) Crate])');
    expect(next({ ...way('otherwise', null, 'Else'), targetReference: ['Crate', 'Shelf'] })).toBe(
      'otherwise (Else) -> ? (targetReference Crate, Shelf)',
    );
    // The answer about the element alone says the target once, and the rest of the way behind it.
    expect(waysText([{ ...odd, isGoTo: true }], true)).toBe(
      '-> ? (targetReference [kind odd, (text) Crate]) (isGoTo yes)',
    );
    expect(waysText([odd], true)).toBe('-> ? (targetReference [kind odd, (text) Crate])');
    // The tag of a connector can write such a name where the way leads somewhere. That is one more thing the file says
    // of the way, and the answer about the element alone has it behind where the way leads, with the rest.
    const twice = { ...way('next', 'Crate'), targetReference: 'Shelf' };
    expect(next(twice)).toBe('-> Crate');
    expect(waysText([twice], true)).toBe('-> Crate (targetReference Shelf)');
    expect(waysText([{ ...twice, isGoTo: true }], true)).toBe('-> Crate (targetReference Shelf, isGoTo yes)');
    // A way whose file names an empty target, or says that it has none, ends, and leads to no element with no name.
    for (const nothing of ['', null]) {
      const empty = { ...way('next', null), targetReference: nothing };
      expect(next(empty), String(nothing)).toBe('(ends)');
      expect(waysText([empty], true), String(nothing)).toBe('(ends)');
      expect(waysText([{ ...empty, isGoTo: true }], true), String(nothing)).toBe('(ends) (isGoTo yes)');
    }
  });

  it('say on the line of an outcome or an event when it is taken', () => {
    const is = (name: string, value: string | null): JsonValue => ({
      leftValueReference: name,
      operator: 'EqualTo',
      ...(value === null ? {} : { rightValue: { stringValue: value } }),
    });
    expect(
      details({
        kind: 'decision',
        rules: [
          { name: 'One', conditionLogic: 'or', conditions: [is('a', 'x\r\n   y'), is('b', null)] },
          { name: 'Two', conditionLogic: 'and' },
          { name: 'Three', conditions: [is('c', '')], doesRequireRecordChangedToMeetCriteria: true },
          { name: 'Four', conditions: [is('d', 'x')], doesRequireRecordChangedToMeetCriteria: false },
        ],
      }).split('\n'),
    ).toEqual([
      'if a = "x y" or b = (no value)',
      'if (no condition)',
      'if c = "", and a change made it so',
      'if d = "x"',
    ]);
    expect(
      details({
        kind: 'wait',
        waitEvents: [
          {
            name: 'Bell',
            eventType: 'AlarmEvent',
            inputParameters: [{ name: 'AlarmTime', value: { elementReference: 'varDue' } }],
          },
          {
            name: 'Horn',
            conditions: [is('a', 'x')],
            conditionLogic: 'and',
            object: 'Crate__c',
            filters: [is('b', 'y'), is('c', 'z')],
            filterLogic: 'or',
          },
          { name: 'None' },
        ],
      }).split('\n'),
    ).toEqual(['AlarmEvent with AlarmTime = varDue', 'Crate__c if a = "x" where b = "y" or c = "z"', '-']);
  });

  it('say what a rule of a screen does behind the fields that the screen shows', () => {
    const is = { leftValueReference: 'Country', operator: 'EqualTo', rightValue: { stringValue: 'FR' } };
    const rule = {
      conditions: [is],
      ruleActions: [
        { attribute: 'isVisible', fieldReference: 'City', value: { booleanValue: false } },
        { attribute: 'isRequired', fieldReference: 'Street' },
      ],
    };
    const fields = [
      { name: 'Country' },
      {
        name: 'Part',
        fieldType: 'RegionContainer',
        fields: [{ name: 'Column', fields: [{ name: 'City' }, { name: 'Street' }] }],
      },
      { fieldType: 'DisplayText' },
    ];
    expect(details({ kind: 'screen', rules: [rule], fields }).split('\n')).toEqual([
      'shows Country, City, Street, DisplayText',
      'if Country = "FR": isVisible of City is false, isRequired of Street is (no value)',
    ]);
  });

  it('say what a step does with records it finds, and put a fact of several lines on one', () => {
    expect(
      details({
        kind: 'create',
        object: 'Crate__c',
        doesUpsert: true,
        operationOneMatchingRecord: 'update',
        inputAssignments: [{ field: 'Kind__c', value: { stringValue: 'one\ntwo' } }, { field: 'Rate__c' }],
        assignRecordIdToReference: 'varId',
      }).split('\n'),
    ).toEqual([
      'Crate__c',
      'with Kind__c = "one two"; Rate__c = (no value)',
      'its id into varId',
      'doesUpsert yes',
      'operationOneMatchingRecord update',
    ]);
    expect(
      details({
        kind: 'start',
        triggerType: 'RecordAfterSave',
        object: 'Crate__c',
        recordTriggerType: 'Update',
        conditions: [{ leftValueReference: 'a', operator: 'IsNull', rightValue: { booleanValue: true } }],
        filters: [{ field: 'b', operator: 'EqualTo', value: { stringValue: 'x' } }],
        filterFormula: 'ISNEW()',
      }).split('\n'),
    ).toEqual(['RecordAfterSave, Crate__c, Update', 'where b = "x"', 'where a is null', 'if ISNEW()']);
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
    expect(details({ kind: 'loop', collectionReference: 'all', assignNextValueToReference: 'one' })).toBe(
      'over all\neach one in one',
    );
    // An order without a field is said as the file has it.
    expect(details({ kind: 'lookup', sortOrder: 'Asc' })).toBe('sortOrder Asc');
    expect(details({ kind: 'lookup', sortField: 'Name' })).toBe('sorted by Name');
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
    const tasks = WORKFLOW_COLUMNS['tasks'];
    expect(cell(tasks, 'DUE', { dueDateOffset: '2' })).toBe('2 days after the rule starts');
    expect(cell(tasks, 'DUE', { dueDateOffset: '-3', offsetFromField: 'Due__c' })).toBe('3 days before Due__c');
    expect(cell(tasks, 'DUE', {})).toBe('');
    expect(cell(tasks, 'ASSIGNED TO', { assignedToType: 'role', assignedTo: 'Clerks' })).toBe('role Clerks');
  });

  it('say whom an email alert tells, and from whom', () => {
    const alerts = WORKFLOW_COLUMNS['alerts'];
    const alert = {
      template: 'unfiled$public/Shut_Out',
      recipients: [
        { type: 'owner' },
        { type: 'userLookup', field: 'Keeper__c' },
        { type: 'role', recipient: 'Clerks' },
      ],
      ccEmails: ['one@example.com', 'two@example.com'],
      senderType: 'OrgWideEmailAddress',
      senderAddress: 'desk@example.com',
    };
    expect(cell(alerts, 'RECIPIENTS', alert).split('\n')).toEqual([
      'owner',
      'userLookup Keeper__c',
      'role Clerks',
      'one@example.com, two@example.com',
    ]);
    expect(cell(alerts, 'SENDER', alert)).toBe('OrgWideEmailAddress desk@example.com');
    expect(cell(alerts, 'SENDER', { senderType: 'CurrentUser' })).toBe('CurrentUser');
  });
});
