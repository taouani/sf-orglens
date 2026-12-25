/**
 * What is inside a flow and a file of workflow rules (decision record 0243), read from files that a test writes: the
 * forms the fixture project does not have.
 */
import { describe, expect, it } from 'vitest';
import { buildKey } from '../src/core/keys.ts';
import { showComponent } from '../src/engines/show.ts';
import { ACTIONS_OF_START, BRANCHES, FLOW_LISTS, OWN_OF_FLOW, WAYS } from '../src/engines/view-flows.ts';
import { WORKFLOW_LISTS, WORKFLOW_TYPES } from '../src/engines/view-workflows.ts';
import { NAMED_BY, type ComponentToShow, type ComponentView, type ShownItem } from '../src/engines/view.ts';
import { elementsOf, entryType, typesBelow, type LibraryElement } from './helpers/library-types.ts';
import { entries, held, said, saying, snapshot } from './helpers/views.ts';
import { xml } from './helpers/written-source.ts';

const FILE = 'flows/Stall.flow-meta.xml';
const partOf = (name: string): ComponentToShow => ({
  key: buildKey({ type: 'Flow', fullName: 'Stall', subs: [{ kind: 'element', name }] }),
  name: `Stall.${name}`,
  path: FILE,
});
/** Shows a flow of the given lines, or one element of it. */
const flow = (lines: readonly string[], element?: string): ComponentView => {
  const whole = held('Flow:Stall', FILE);
  const names = [...lines.join('').matchAll(/<name>(\w+)<\/name>/g)].map(([, name = '']) => name);
  const shown = element === undefined ? whole : partOf(element);
  return showComponent(
    shown,
    snapshot({ [FILE]: xml('Flow', ...lines) }, [whole, ...[...new Set(names)].map(partOf)]),
    null,
  );
};
const to = (name: string, by = 'connector', more = ''): string =>
  `<${by}>${more}<targetReference>${name}</targetReference></${by}>`;
const element = (group: string, name: string, ...inside: string[]): string =>
  `<${group}><name>${name}</name>${inside.join('')}</${group}>`;
const items = (view: ComponentView, section: string): readonly ShownItem[] =>
  view.sections.find((one) => one.name === section)?.items ?? [];
const order = (view: ComponentView): string[] =>
  items(view, 'flowElements').map((item) => `${item.name}${item.attributes['reached'] === true ? '' : '?'}`);
const ways = (view: ComponentView, name: string): unknown =>
  items(view, 'flowElements').find((item) => item.name === name)?.attributes['next'];
const way = (kind: string, target: string | null, name: string | null = null, label: string | null = null) => ({
  way: kind,
  name,
  label,
  to: target,
});

describe('the elements of a flow', () => {
  it('are in the order they run, and those that nothing leads to come last', () => {
    const view = flow([
      element('assignments', 'Astray', to('Windup')),
      element('assignments', 'Windup'),
      element('assignments', 'Mark', to('Rounds')),
      element('decisions', 'Pick', to('Windup', 'defaultConnector'), `<rules><name>One</name>${to('Rounds')}</rules>`),
      element('loops', 'Rounds', to('Mark', 'nextValueConnector'), to('Windup', 'noMoreValuesConnector')),
      element('recordUpdates', 'Save', to('Pick'), to('Mishap', 'faultConnector')),
      element('screens', 'Mishap'),
      `<start>${to('Save')}</start>`,
    ]);
    expect(order(view)).toEqual(['flow-start', 'Save', 'Pick', 'Rounds', 'Mark', 'Windup', 'Mishap', 'Astray?']);
    expect(items(view, 'flowElements').map((item) => item.key)).toContain('Flow:stall#element:astray');
  });

  it('start at the element an older flow names, and a group is run by its elements', () => {
    const view = flow([
      element('groups', 'Pack', to('Sorry', 'faultConnector')),
      element('screens', 'Sorry'),
      element('steps', 'Second'),
      element('steps', 'First', '<group>Pack</group>', to('Second', 'connectors'), to('nowhere', 'connectors')),
      '<startElementReference>first</startElementReference>',
    ]);
    expect(view.attributes['startElementReference']).toBe('first');
    expect(order(view)).toEqual(['First', 'Second', 'Pack', 'Sorry']);
  });

  it('are in their order also where nothing leads to the first of them', () => {
    const view = flow([
      element('screens', 'Third', to('Third')),
      element('assignments', 'Second', to('Third')),
      element('assignments', 'First', to('Second')),
      element('assignments', 'Hoist', to('Winch')),
      element('assignments', 'Winch', to('Hoist')),
      element('screens', 'Hello'),
      `<start>${to('Hello')}</start>`,
    ]);
    expect(order(view)).toEqual(['flow-start', 'Hello', 'First?', 'Second?', 'Third?', 'Hoist?', 'Winch?']);
  });

  it('are of any kind the flow goes through, and what else has a name is a resource', () => {
    const view = flow([
      element('kettles', 'Kettle', to('Trough'), '<lid>on</lid>'),
      element('recordUpdates', 'Trough', to('Chute', 'faultConnector')),
      element('chutes', 'Chute'),
      element('spigots', 'Spigot', `<spouts><name>left</name>${to('Trough')}</spouts>`),
      element('ladles', 'Ladle', '<spouts><name>right</name></spouts>'),
      `<start>${to('Kettle')}</start>`,
    ]);
    expect(order(view)).toEqual(['flow-start', 'Kettle', 'Trough', 'Chute', 'Spigot?']);
    const of = (name: string): Record<string, unknown> =>
      saying(items(view, 'flowElements').find((item) => item.name === name)?.attributes ?? {});
    expect(of('Kettle')).toEqual({
      kind: 'unknown',
      element: 'kettles',
      next: [way('next', 'Trough')],
      reached: true,
      lid: 'on',
    });
    // Nothing says that the flow ends at an element of such a kind, so it has no way.
    expect(of('Chute')).toEqual({ kind: 'unknown', element: 'chutes', reached: true });
    expect(of('Spigot')).toMatchObject({ next: [way('path', 'Trough', 'left')], reached: false });
    expect(entries(view, 'otherResources')).toEqual([
      { line: 7, name: 'Ladle', kind: 'unknown', element: 'ladles', spouts: { name: 'right' } },
    ]);
    expect(view.elements).toEqual([]);
  });

  it('are the first of a name where the file holds two', () => {
    const view = flow([
      element('screens', 'Twin', to('Twin')),
      element('assignments', 'Twin'),
      '<screens><label>No name</label></screens>',
      `<start>${to('Twin')}</start>`,
    ]);
    expect(items(view, 'flowElements').map(({ name, key, attributes }) => [name, key, attributes['kind']])).toEqual([
      ['flow-start', null, 'start'],
      ['Twin', 'Flow:stall#element:twin', 'screen'],
      ['Twin', null, 'assignment'],
      ['', null, 'screen'],
    ]);
  });

  it('are read of a flow of any length', () => {
    const count = 20_000;
    const steps = Array.from({ length: count }, (_, at) =>
      element('assignments', `S${String(at)}`, to(`S${String(at + 1)}`)),
    );
    const names = order(flow([...steps.reverse(), `<start>${to('S0')}</start>`]));
    expect(names).toHaveLength(count + 1);
    expect(names.slice(0, 3)).toEqual(['flow-start', 'S0', 'S1']);

    // More resources of a kind that is not known than a call of a function takes as arguments.
    const many = 200_000;
    const whole = held('Flow:Stall', FILE);
    const ladles = Array.from({ length: many }, (_, at) => `<ladles><name>L${String(at)}</name></ladles>`);
    const file = xml('Flow', ladles.join(''));
    const view = showComponent(whole, snapshot({ [FILE]: file }, [whole]), null);
    expect(items(view, 'otherResources')).toHaveLength(many);
  });

  it('are read in a time that grows with the length of what the answer about the flow leaves to another', () => {
    // The place of an element on the canvas is left to the answer about the element alone.
    const many = 400_000;
    const started = performance.now();
    const view = flow([element('assignments', 'Mark', '<locationX/>'.repeat(many))]);
    expect(entries(view, 'flowElements')).toEqual([
      { line: 3, name: 'Mark', kind: 'assignment', next: [way('next', null)], reached: false },
    ]);
    const alone = flow([element('assignments', 'Mark', '<locationX/>'.repeat(many))], 'Mark');
    expect(alone.elements).toHaveLength(many);
    // Both take about a second, and more than a minute where the time grows with the square of the length.
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

describe('the ways out of an element', () => {
  it('name the outcomes, the paths and the events, with the fault last', () => {
    const view = flow([
      element(
        'decisions',
        'Pick',
        to('Pick', 'defaultConnector', '<isGoTo>true</isGoTo>'),
        '<defaultConnectorLabel>Else</defaultConnectorLabel>',
        `<rules><name>One</name>${to('Wait')}<label>The first</label></rules>`,
        '<rules><name>Two</name><label>The second</label></rules>',
      ),
      element('decisions', 'Bare'),
      element(
        'waits',
        'Wait',
        to('Bare', 'defaultConnector'),
        to('Sorry', 'faultConnector'),
        `<waitEvents><name>Bell</name>${to('Call')}<label>The bell</label></waitEvents>`,
      ),
      element(
        'actionCalls',
        'Call',
        to('Sorry', 'faultConnector'),
        to('Bare', 'timeoutConnector'),
        `<actionCallPaths>${to('Pick')}<pathName>left</pathName></actionCallPaths>`,
        to('Sorry'),
      ),
      element('screens', 'Sorry', '<rules><label>Hides a field</label></rules>'),
      `<start>${to('Pick')}<scheduledPaths><name>Later</name>${to('Bare')}<label>Much later</label></scheduledPaths></start>`,
    ]);
    expect(ways(view, 'Pick')).toEqual([
      way('outcome', 'Wait', 'One', 'The first'),
      way('outcome', null, 'Two', 'The second'),
      { ...way('otherwise', 'Pick', null, 'Else'), isGoTo: true },
    ]);
    // A decision always has a way for what no outcome takes, also where the file says nothing of it.
    expect(ways(view, 'Bare')).toEqual([way('otherwise', null)]);
    expect(ways(view, 'Wait')).toEqual([
      way('event', 'Call', 'Bell', 'The bell'),
      way('otherwise', 'Bare'),
      way('fault', 'Sorry'),
    ]);
    expect(ways(view, 'Call')).toEqual([
      way('path', 'Pick', 'left'),
      way('next', 'Sorry'),
      way('timeout', 'Bare'),
      way('fault', 'Sorry'),
    ]);
    // The rules of a screen lead nowhere.
    expect(ways(view, 'Sorry')).toEqual([way('next', null)]);
    expect(ways(view, 'flow-start')).toEqual([way('next', 'Pick'), way('path', 'Bare', 'Later', 'Much later')]);
  });

  it('say where the flow ends, which a file says by naming nothing', () => {
    const view = flow([
      element('recordUpdates', 'Trough', to('Sorry', 'faultConnector')),
      element('loops', 'Hoist', to('Trough', 'nextValueConnector')),
      element(
        'waits',
        'Barge',
        '<defaultConnectorLabel>Else</defaultConnectorLabel>',
        `<waitEvents><name>Bell</name></waitEvents>`,
      ),
      element('actionCalls', 'Tiller', `<paths><name>One</name>${to('Trough')}</paths>`),
      element('screens', 'Sorry'),
      element('experiments', 'Funnel', '<paths><name>One</name></paths>'),
      element('groups', 'Pack'),
      '<start><scheduledPaths><pathType>AsyncAfterCommit</pathType>' + to('Trough') + '</scheduledPaths></start>',
    ]);
    expect(ways(view, 'Trough')).toEqual([way('next', null), way('fault', 'Sorry')]);
    expect(ways(view, 'Hoist')).toEqual([way('each', 'Trough'), way('after-last', null)]);
    expect(ways(view, 'Barge')).toEqual([way('event', null, 'Bell'), way('otherwise', null, null, 'Else')]);
    // An action or an experiment with paths goes one of them, and a group is no step of the flow.
    expect(ways(view, 'Tiller')).toEqual([way('path', 'Trough', 'One')]);
    expect(ways(view, 'Funnel')).toEqual([way('path', null, 'One')]);
    expect(ways(view, 'Pack')).toEqual([]);
    // What a start does at once, and a path that has no name.
    expect(ways(view, 'flow-start')).toEqual([way('next', null), way('path', 'Trough', 'AsyncAfterCommit')]);

    // The label of the way that no other fits is said with that way, and stays a fact of an element that has none.
    const labelled = '<defaultConnectorLabel>Else</defaultConnectorLabel>';
    const other = flow([
      element('actionCalls', 'Tiller', labelled, `<paths><name>One</name>${to('Hello')}</paths>`),
      element('screens', 'Hello'),
    ]);
    expect(ways(other, 'Tiller')).toEqual([way('path', 'Hello', 'One')]);
    expect(entries(other, 'flowElements')[0]).toMatchObject({ name: 'Tiller', defaultConnectorLabel: 'Else' });
    expect(
      entries(view, 'flowElements').filter((entry) => JSON.stringify(entry).includes('defaultConnectorLabel')),
    ).toEqual([]);
  });

  it('lead to an element only where the file names it in the form that is understood', () => {
    const odd = '<connector><targetReference kind="odd">Mark</targetReference></connector>';
    const twice =
      '<defaultConnector><targetReference>Mark</targetReference><targetReference>Windup</targetReference></defaultConnector>';
    const view = flow([
      element('assignments', 'Mark', to('Windup')),
      element('assignments', 'Windup'),
      element('screens', 'Hello', odd),
      element(
        'decisions',
        'Pick',
        twice,
        `<rules><name kind="odd">One</name><label kind="odd">The first</label>${to('Hello')}</rules>`,
      ),
      `<start>${to('Hello')}</start>`,
    ]);
    // Such a way leads nowhere that the answer names: it has what the file writes, and the flow is not followed there.
    expect(ways(view, 'Hello')).toEqual([{ ...way('next', null), targetReference: { kind: 'odd', '(text)': 'Mark' } }]);
    expect(ways(view, 'Pick')).toEqual([
      way('outcome', 'Hello'),
      { ...way('otherwise', null), targetReference: ['Mark', 'Windup'] },
    ]);
    expect(order(view)).toEqual(['flow-start', 'Hello', 'Mark?', 'Windup?', 'Pick?']);
    // The name and the label of an outcome that are not understood stay with the outcome.
    expect(entries(view, 'flowElements').at(-1)).toMatchObject({
      rules: [{ name: { kind: 'odd', '(text)': 'One' }, label: { kind: 'odd', '(text)': 'The first' } }],
    });
    expect(view.elements).toEqual([]);

    // A way that leads somewhere keeps what the tag of its connector writes under the name of the target, and one
    // whose target is empty, or says that it has no value, leads nowhere and says what the file writes.
    const tagged = flow([
      element(
        'assignments',
        'Mark',
        '<connector targetReference="Windup"><targetReference>Hello</targetReference></connector>',
      ),
      element('assignments', 'Hello', '<connector><targetReference/></connector>'),
      element(
        'assignments',
        'Windup',
        '<connector xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><targetReference xsi:nil="true"/></connector>',
      ),
      `<start>${to('Mark')}</start>`,
    ]);
    expect(ways(tagged, 'Mark')).toEqual([{ ...way('next', 'Hello'), targetReference: 'Windup' }]);
    expect(ways(tagged, 'Hello')).toEqual([{ ...way('next', null), targetReference: '' }]);
    expect(ways(tagged, 'Windup')).toEqual([{ ...way('next', null), targetReference: null }]);
    expect(order(tagged)).toEqual(['flow-start', 'Mark', 'Hello', 'Windup?']);

    // The element a flow starts at and the group of a step are followed in the same way.
    const older = flow([
      element('groups', 'Pack'),
      element('steps', 'Second'),
      element('steps', 'First', '<group kind="odd">Pack</group>', to('Second', 'connectors')),
      '<startElementReference kind="odd">First</startElementReference>',
    ]);
    expect(older.attributes['startElementReference']).toBeNull();
    expect(said(older.elements)).toEqual(['startElementReference(kind=odd (text)=First)']);
    expect(order(older)).toEqual(['Pack?', 'First?', 'Second?']);
    expect(entries(older, 'flowElements')[1]).toMatchObject({ group: { kind: 'odd', '(text)': 'Pack' } });

    // What an element of a kind that is not known is, an element or a resource, shows in the ways that are followed.
    const unknown = flow([element('kettles', 'Kettle', odd.replace('Mark', 'Ladle')), element('ladles', 'Ladle')]);
    expect(order(unknown)).toEqual(['Kettle?']);
    expect(entries(unknown, 'otherResources')).toMatchObject([{ name: 'Ladle', kind: 'unknown' }]);
    // So it is for the element that a flow of an older form starts at.
    const started = flow([
      element('ladles', 'Ladle'),
      '<startElementReference kind="odd">Ladle</startElementReference>',
    ]);
    expect(order(started)).toEqual([]);
    expect(entries(started, 'otherResources')).toMatchObject([{ name: 'Ladle', kind: 'unknown' }]);
    const plainly = flow([element('ladles', 'Ladle'), '<startElementReference>Ladle</startElementReference>']);
    expect(order(plainly)).toEqual(['Ladle']);
  });

  it('are those of the action that a start holds', () => {
    for (const action of ACTIONS_OF_START) {
      const view = flow([
        element('screens', 'Hello'),
        element('screens', 'Sorry'),
        `<start><${action}><actionName>Fetch</actionName>${to('Hello')}${to('Sorry', 'faultConnector')}</${action}></start>`,
      ]);
      expect(order(view), action).toEqual(['flow-start', 'Hello', 'Sorry']);
      expect(ways(view, 'flow-start'), action).toEqual([way('next', 'Hello'), way('fault', 'Sorry')]);
      expect(entries(view, 'flowElements')[0], action).toMatchObject({ [action]: { actionName: 'Fetch' } });
    }
  });
});

describe('what an element and a resource of a flow say', () => {
  const PLACED = '<locationX>1</locationX><processMetadataValues><name>a</name></processMetadataValues>';

  it('is everything the file says, with a list for what can stand more than once', () => {
    const lookup = element(
      'recordLookups',
      'Find',
      PLACED,
      '<filters><field>Id</field><operator>EqualTo</operator><value><stringValue>true</stringValue></value></filters>',
      '<object>Stall__c</object><queriedFields>Id</queriedFields><surprise>new</surprise>',
    );
    const facts = {
      kind: 'lookup',
      next: [way('next', null)],
      reached: false,
      filters: [{ field: 'Id', operator: 'EqualTo', value: { stringValue: 'true' } }],
      object: 'Stall__c',
      queriedFields: ['Id'],
      surprise: 'new',
    };
    const whole = flow([lookup, '<surprise>also</surprise>']);
    expect(entries(whole, 'flowElements')).toEqual([{ line: 3, name: 'Find', ...facts }]);
    // What the builder keeps is left to the answer about the element alone.
    expect(said(whole.elements)).toEqual(['surprise=also']);
    const alone = flow([lookup], 'Find');
    expect(saying(alone.attributes)).toEqual(facts);
    expect(alone.sections).toEqual([]);
    expect(said(alone.elements)).toEqual(['locationX=1', 'processMetadataValues(name=a)']);
  });

  it('keeps what the file writes under a name that the answer uses for something of its own', () => {
    const view = flow([
      element(
        'assignments',
        'Mark',
        '<kind>odd</kind><element>other</element><next>Windup</next><reached>never</reached>',
        to('Windup', 'connector', '<way>back</way><to>nowhere</to><name>mine</name><isGoTo>true</isGoTo>'),
      ),
      // A connector that leads nowhere, and a resource, which has no way and is not reached.
      element('assignments', 'Windup', '<connector><to>nowhere</to></connector>'),
      element(
        'variables',
        'varRate',
        '<kind>odd</kind><reached>yes</reached><next>Windup</next><dataType>Number</dataType>',
      ),
      `<start>${to('Mark')}</start>`,
    ]);
    expect(entries(view, 'flowElements').slice(1)).toEqual([
      {
        line: 3,
        name: 'Mark',
        kind: 'assignment',
        next: [{ ...way('next', 'Windup'), isGoTo: true, '(written)': { way: 'back', to: 'nowhere', name: 'mine' } }],
        reached: true,
        // The answer says the name of the element of the file only of a kind that is not known. So of this one it says
        // nothing of its own under that name, and what the file writes there is a fact of the file as any other.
        element: 'other',
        '(written)': { kind: 'odd', next: 'Windup', reached: 'never' },
      },
      {
        line: 4,
        name: 'Windup',
        kind: 'assignment',
        next: [{ ...way('next', null), '(written)': { to: 'nowhere' } }],
        reached: true,
      },
    ]);
    // A resource has no way and is not reached, so the answer says nothing of its own under those names: what a file
    // writes there is a fact of the file as any other.
    expect(entries(view, 'variables')).toEqual([
      {
        line: 5,
        name: 'varRate',
        kind: 'variable',
        dataType: 'Number',
        reached: 'yes',
        next: 'Windup',
        '(written)': { kind: 'odd' },
      },
    ]);
    expect(view.elements).toEqual([]);

    // An element that names no way has an empty list of them. That says nothing, and what its file writes under the
    // name of the list still does not take its place.
    const none = flow([
      element('groups', 'Pack', '<next>Windup</next>'),
      element('steps', 'First', '<group>Pack</group>'),
    ]);
    expect(items(none, 'flowElements').find((item) => item.name === 'Pack')).toMatchObject({
      name: 'Pack',
      attributes: { kind: 'group', next: [], '(written)': { next: 'Windup' } },
    });

    // An element of a kind that is not known says the name of its element, and the file cannot say another.
    const unknown = flow([
      element('kettles', 'Kettle', '<element>other</element>', to('Ladle')),
      element('ladles', 'Ladle', '<element>other</element>'),
    ]);
    expect(entries(unknown, 'flowElements')).toMatchObject([
      { name: 'Kettle', kind: 'unknown', element: 'kettles', '(written)': { element: 'other' } },
      { name: 'Ladle', kind: 'unknown', element: 'ladles', '(written)': { element: 'other' } },
    ]);
    // So does a resource of such a kind, and one of a kind that is known says nothing under that name.
    const resources = flow([
      element('ladles', 'Ladle', '<element>other</element><reached>yes</reached>'),
      element('constants', 'rate', '<element>other</element>'),
    ]);
    expect(entries(resources, 'otherResources')).toEqual([
      { line: 3, name: 'Ladle', kind: 'unknown', element: 'ladles', reached: 'yes', '(written)': { element: 'other' } },
    ]);
    expect(entries(resources, 'constants')).toEqual([{ line: 4, name: 'rate', kind: 'constant', element: 'other' }]);
  });

  it('keeps what the tag of an element says under the name of something that is left to the answer about it alone', () => {
    const pick =
      '<decisions locationX="left" grip="firm"><name>Pick</name><locationX>5</locationX><locationY>6</locationY></decisions>';
    const facts = {
      kind: 'decision',
      next: [way('otherwise', null)],
      reached: false,
      // What a tag says is of the entry, whatever its name.
      locationX: 'left',
      grip: 'firm',
    };
    const whole = flow([pick]);
    expect(entries(whole, 'flowElements')).toEqual([{ line: 3, name: 'Pick', ...facts }]);
    expect(whole.elements).toEqual([]);
    const alone = flow([pick], 'Pick');
    expect(saying(alone.attributes)).toEqual(facts);
    expect(said(alone.elements)).toEqual(['locationX=5', 'locationY=6']);
  });

  it('is a flag only where the Metadata API has one of the name', () => {
    const view = flow([
      element(
        'decisions',
        'Pick',
        '<label>true</label>',
        `<rules><name>true</name><conditions><leftValueReference>rate</leftValueReference><operator>EqualTo</operator><rightValue><stringValue>false</stringValue></rightValue></conditions>`,
        '<doesRequireRecordChangedToMeetCriteria>true</doesRequireRecordChangedToMeetCriteria></rules>',
      ),
      element(
        'customErrors',
        'Stop',
        '<customErrorMessages><errorMessage>true</errorMessage><isFieldError>false</isFieldError></customErrorMessages>',
      ),
    ]);
    expect(entries(view, 'flowElements')).toMatchObject([
      {
        label: 'true',
        rules: [
          {
            name: 'true',
            conditions: [{ rightValue: { stringValue: 'false' } }],
            doesRequireRecordChangedToMeetCriteria: true,
          },
        ],
      },
      { customErrorMessages: [{ errorMessage: 'true', isFieldError: false }] },
    ]);
  });

  it('is the name of a start, and a text with its white space', () => {
    const view = flow([
      `<start><name>Opening</name></start>`,
      element('textTemplates', 'note', '<text> Hello  </text>'),
      element('formulas', 'both', '<expression>  A &amp; B </expression>'),
    ]);
    // The entry of a start is called `flow-start`, and the name its file writes is an attribute of it.
    expect(entries(view, 'flowElements')).toMatchObject([
      { name: 'flow-start', '(attribute) name': 'Opening', kind: 'start' },
    ]);
    expect(entries(view, 'textTemplates')).toMatchObject([{ text: ' Hello  ' }]);
    expect(entries(view, 'formulas')).toMatchObject([{ expression: '  A & B ' }]);

    // A text whose tag says something says more than a text, and is what the file writes.
    const odd = flow([element('formulas', 'both', '<expression kind="plain"> A </expression>')]);
    expect(entries(odd, 'formulas')).toMatchObject([{ expression: { kind: 'plain', '(text)': ' A ' } }]);
    expect(odd.elements).toEqual([]);
  });

  it('is said of the flow, of what its start says, only where the start says it in the form that is understood', () => {
    const start = (...inside: string[]): ComponentView => flow([`<start>${inside.join('')}</start>`]);
    const plain = start('<triggerType>RecordAfterSave</triggerType><object>Stall__c</object>');
    expect(saying(plain.attributes)).toEqual({ triggerType: 'RecordAfterSave', object: 'Stall__c' });
    const odd = start(
      '<triggerType kind="odd">RecordAfterSave</triggerType>',
      '<object>Stall__c</object><object>Crate__c</object>',
      '<recordTriggerType><kind>Create</kind></recordTriggerType>',
      '<scheduledPaths><pathType kind="odd">AsyncAfterCommit</pathType></scheduledPaths>',
    );
    // The entry of the start has what the file writes, and the flow says nothing that its entry does not show.
    expect(saying(odd.attributes)).toEqual({});
    expect(entries(odd, 'flowElements')).toEqual([
      {
        line: 3,
        name: 'flow-start',
        kind: 'start',
        next: [way('next', null), way('path', null)],
        reached: true,
        triggerType: { kind: 'odd', '(text)': 'RecordAfterSave' },
        object: ['Stall__c', 'Crate__c'],
        recordTriggerType: { kind: 'Create' },
        scheduledPaths: [{ pathType: { kind: 'odd', '(text)': 'AsyncAfterCommit' } }],
      },
    ]);
    // Each of the three is read so, also where its tag says more.
    const tagged = start(
      '<object kind="odd">Stall__c</object>',
      '<recordTriggerType kind="odd">Create</recordTriggerType>',
    );
    expect(saying(tagged.attributes)).toEqual({});
    expect(entries(tagged, 'flowElements')).toMatchObject([
      { object: { kind: 'odd', '(text)': 'Stall__c' }, recordTriggerType: { kind: 'odd', '(text)': 'Create' } },
    ]);
  });

  it('is not known of a flow of a package that does not show its content', () => {
    const hidden = flow(['<apiVersion>65.0</apiVersion>', '<label>Kiosk</label>']);
    expect(hidden.notShown?.reason).toBe('content-hidden');
    expect(hidden.attributes).toMatchObject({ label: 'Kiosk', apiVersion: '65.0', status: null });
    expect(flow(['<label>Kiosk</label>', '<status>Draft</status>']).notShown).toBeNull();
  });

  it('is in the section of its resource, with the value as the file types it', () => {
    const view = flow([
      element(
        'variables',
        'rate',
        PLACED,
        '<dataType>Number</dataType><scale>2</scale><value><numberValue>1.5</numberValue></value>',
      ),
      element('constants', 'word', '<dataType>String</dataType><value><stringValue>true</stringValue></value>'),
      element('choices', 'yes', '<choiceText>Yes</choiceText><userInput><isRequired>true</isRequired></userInput>'),
      element(
        'dynamicChoiceSets',
        'all',
        '<picklistField>Hatch__c</picklistField><picklistObject>Stall__c</picklistObject>',
      ),
      element('textTemplates', 'note', '<text>true</text>'),
      element('stages', 'one', '<isActive>true</isActive><stageOrder>10</stageOrder>'),
    ]);
    expect(view.sections.map(({ name, items: all }) => [name, all.length])).toEqual([
      ['flowElements', 0],
      ['variables', 1],
      ['formulas', 0],
      ['constants', 1],
      ['choices', 2],
      ['textTemplates', 1],
      ['otherResources', 1],
    ]);
    const of = (section: string): unknown =>
      entries(view, section).map((entry) => {
        const { line, ...rest } = entry as Record<string, unknown>;
        return line === 3 ? rest : null;
      });
    expect(of('variables')).toEqual([
      { name: 'rate', kind: 'variable', dataType: 'Number', scale: 2, value: { numberValue: '1.5' } },
    ]);
    expect(entries(view, 'constants')).toMatchObject([{ value: { stringValue: 'true' } }]);
    expect(entries(view, 'choices')).toMatchObject([
      { kind: 'choice', choiceText: 'Yes', userInput: { isRequired: true } },
      { kind: 'choice-set', picklistField: 'Hatch__c', picklistObject: 'Stall__c' },
    ]);
    expect(entries(view, 'textTemplates')).toMatchObject([{ text: 'true' }]);
    expect(entries(view, 'otherResources')).toMatchObject([{ kind: 'stage', isActive: true, stageOrder: '10' }]);
  });

  it('is masked where its name says that it is a secret, alone and in the flow', () => {
    const value = '<value><stringValue>hush</stringValue></value>';
    const right = value.replaceAll('value>', 'rightValue>');
    const lines = [
      element('variables', 'Api_Token', `<dataType>String</dataType>${value}`),
      element(
        'assignments',
        'Set',
        `<assignmentItems><assignToReference>Api_Token</assignToReference>${value}</assignmentItems>`,
      ),
      element('actionCalls', 'Call', `<inputParameters><name>password</name>${value}</inputParameters>`),
      element(
        'decisions',
        'Pick',
        `<rules><name>One</name><conditions><leftValueReference>$Record.Api_Token__c</leftValueReference><operator>EqualTo</operator>${right}</conditions></rules>`,
      ),
      element(
        'collectionProcessors',
        'Sift',
        `<conditions><objectFieldName>Api_Token__c</objectFieldName>${right}</conditions>`,
        `<mapItems><assignToFieldReference>Api_Token__c</assignToFieldReference>${value}</mapItems>`,
      ),
      element(
        'transforms',
        'Turn',
        '<transformValues><transformValueActions><outputFieldApiName>Api_Token__c</outputFieldApiName>',
        `${value}</transformValueActions></transformValues>`,
      ),
      element(
        'screens',
        'Hello',
        `<rules><ruleActions><fieldReference>Password</fieldReference>${value}</ruleActions></rules>`,
      ),
    ];
    const names = ['Api_Token', 'Set', 'Call', 'Pick', 'Sift', 'Turn', 'Hello'];
    for (const view of [flow(lines), ...names.map((name) => flow(lines, name))]) {
      expect(JSON.stringify(view)).not.toContain('hush');
      expect(JSON.stringify(view)).toContain('[REDACTED]');
    }
  });
});

describe('what is inside a file of workflow rules', () => {
  const RULES = 'workflows/Stall__c.workflow-meta.xml';
  const file = {
    [RULES]: xml(
      'Workflow',
      '<fieldUpdates><fullName>Shut</fullName><field>Hatch__c</field><literalValue>x</literalValue></fieldUpdates>',
      '<rules><fullName>Late</fullName><actions><name>Shut</name><type>FieldUpdate</type></actions><active>true</active><note>n</note></rules>',
      '<rules><fullName>Late</fullName><active>false</active></rules>',
      '<send><fullName>Ferry</fullName><action>DraftArticle</action></send>',
      '<surprise>new</surprise>',
    ),
  };
  const parts = [
    held('Workflow:Stall__c', RULES),
    held('WorkflowFieldUpdate:Stall__c.Shut', RULES),
    held('WorkflowRule:Stall__c.Late', RULES),
  ];
  const show = (at: number): ComponentView => {
    const part = parts[at];
    if (part === undefined) throw new Error('nothing to show');
    return showComponent(part, snapshot(file, parts), null);
  };

  it('is its rules and actions, each as it is alone', () => {
    const view = show(0);
    expect(view.attributes).toEqual({ object: 'Stall__c' });
    const late = { active: true, actions: [{ name: 'Shut', type: 'FieldUpdate' }], note: 'n' };
    expect(entries(view, 'rules')).toEqual([
      { line: 4, name: 'Late', ...late },
      { line: 5, name: 'Late', active: false },
    ]);
    // The second entry of a name is no component.
    expect(items(view, 'rules').map((item) => item.key)).toEqual(['WorkflowRule:stall__c.late', null]);
    expect(entries(view, 'send')).toEqual([{ line: 6, name: 'Ferry', action: 'DraftArticle' }]);
    expect(said(view.elements)).toEqual(['surprise=new']);

    const alone = show(2);
    expect(saying(alone.attributes)).toEqual(late);
    expect(alone).toMatchObject({ file: RULES, line: 4, sections: [], elements: [] });
    expect(saying(show(1).attributes)).toEqual({ field: 'Hatch__c', literalValue: 'x' });
  });

  it('are read from a file of each, where a project lays them out so', () => {
    const folder = 'workflows/Stall__c';
    const SHUT = `${folder}/workflowFieldUpdates/Shut.workflowFieldUpdate-meta.xml`;
    const LATE = `${folder}/workflowRules/Late.workflowRule-meta.xml`;
    const LOST = `${folder}/workflowRules/Lost.workflowRule-meta.xml`;
    const apart = {
      [RULES]: xml('Workflow', '<fullName>Stall__c</fullName>'),
      [SHUT]: xml('WorkflowFieldUpdate', '<fullName>Shut</fullName>', '<field>Hatch__c</field>', '<note>n</note>'),
      [LATE]: xml('WorkflowRule', '<active>true</active>'),
      [LOST]: '<WorkflowRule',
    };
    const all = [
      held('Workflow:Stall__c', RULES),
      held('WorkflowFieldUpdate:Stall__c.Shut', SHUT),
      held('WorkflowRule:Stall__c.Late', LATE),
      held('WorkflowRule:Stall__c.Lost', LOST),
      // Something names this one, and no file has it.
      held('WorkflowTask:Stall__c.Call', null),
    ];
    const [whole] = all;
    if (whole === undefined) throw new Error('nothing to show');
    const view = showComponent(whole, snapshot(apart, all), null);
    // The lines of another file are not those of this one.
    expect(entries(view, 'fieldUpdates')).toEqual([{ line: null, name: 'Shut', field: 'Hatch__c', note: 'n' }]);
    expect(items(view, 'rules')).toMatchObject([
      { key: 'WorkflowRule:stall__c.late', name: 'Late', line: null, attributes: { active: true } },
      { key: 'WorkflowRule:stall__c.lost', name: 'Lost', line: null, attributes: {} },
    ]);
    expect(items(view, 'tasks')).toMatchObject([{ key: 'WorkflowTask:stall__c.call', attributes: {} }]);
    expect(view.notShown).toMatchObject({ reason: 'not-read' });
    expect(view.notShown?.message).toContain('Lost');
    expect(view.elements).toEqual([]);
  });

  it('is the component the snapshot holds also where the tag of its name says more', () => {
    const odd = {
      [RULES]: xml('Workflow', '<rules><fullName kind="odd">Late</fullName><active>true</active></rules>'),
    };
    const [whole, , late] = parts;
    if (whole === undefined || late === undefined) throw new Error('nothing to show');
    // The name is read as the analysis reads it, and what its tag says is kept with the entry.
    const written = { active: true, fullName: { kind: 'odd', '(text)': 'Late' } };
    const view = showComponent(whole, snapshot(odd, parts), null);
    expect(items(view, 'rules').map((item) => item.key)).toEqual(['WorkflowRule:stall__c.late']);
    expect(entries(view, 'rules')).toEqual([{ line: 3, name: 'Late', ...written }]);
    expect(saying(showComponent(late, snapshot(odd, parts), null).attributes)).toEqual(written);
  });

  it('keep what the file of the object says of a rule that is read in a file of its own', () => {
    const LATE = 'workflows/Stall__c/workflowRules/Late.workflowRule-meta.xml';
    const both = {
      [RULES]: xml('Workflow', '<rules><fullName>Late</fullName><active>false</active></rules>'),
      [LATE]: xml('WorkflowRule', '<fullName>Late</fullName>', '<active>true</active>'),
    };
    const all = [held('Workflow:Stall__c', RULES), held('WorkflowRule:Stall__c.Late', LATE)];
    const [whole] = all;
    if (whole === undefined) throw new Error('nothing to show');
    const view = showComponent(whole, snapshot(both, all), null);
    expect(entries(view, 'rules')).toEqual([{ line: null, name: 'Late', active: true }]);
    expect(said(view.elements)).toEqual(['rules(fullName=Late active=false)']);
  });

  it('is a text also where one says true, and each address of an alert, also an empty one', () => {
    const [whole] = parts;
    if (whole === undefined) throw new Error('nothing to show');
    const shown = (...lines: string[]): ComponentView =>
      showComponent(whole, snapshot({ [RULES]: xml('Workflow', ...lines) }, [whole]), null);
    const view = shown(
      '<alerts><fullName>Tell</fullName><ccEmails>one</ccEmails><ccEmails></ccEmails><ccEmails>two</ccEmails></alerts>',
      '<fieldUpdates><fullName>Shut</fullName><literalValue>true</literalValue></fieldUpdates>',
      '<rules><fullName>Late</fullName><criteriaItems><field>Hatch__c</field><operation>equals</operation><value>true</value></criteriaItems></rules>',
    );
    expect(entries(view, 'alerts')).toEqual([{ line: 3, name: 'Tell', ccEmails: ['one', '', 'two'] }]);
    expect(entries(view, 'fieldUpdates')).toMatchObject([{ literalValue: 'true' }]);
    expect(entries(view, 'rules')).toMatchObject([{ criteriaItems: [{ value: 'true' }] }]);
    // An entry that says it has no value is no address, so the list is shown as the file writes it.
    const nil = '<ccEmails xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/>';
    const [alert] = items(shown(`<alerts><fullName>Tell</fullName>${nil}</alerts>`), 'alerts');
    expect(alert?.attributes['ccEmails']).toEqual([null]);
  });
});

describe('what the views of flows and workflow rules know of the file', () => {
  const lists = (all: readonly LibraryElement[]): string[] =>
    [...new Set(all.filter((one) => one.type.endsWith('[]')).map((one) => one.name))].sort();
  const ofFlow = typesBelow('Flow');
  const inFlow = [...ofFlow.values()].flat();

  it('is each list and each way of a flow that the Salesforce library declares', () => {
    expect(lists(inFlow)).toEqual([...FLOW_LISTS].sort());
    // No element is a list in one place and none in another.
    expect(inFlow.filter((one) => FLOW_LISTS.has(one.name) && !one.type.endsWith('[]'))).toEqual([]);
    const connectors = inFlow.filter((one) => /^FlowConnector\b/.test(one.type)).map((one) => one.name);
    expect(new Set(connectors)).toEqual(new Set(Object.keys(WAYS)));
    // An entry of a list that has a connector is a branch.
    const isElement = (type: string): boolean => elementsOf(type).some((held) => held.name === 'locationX');
    const leads = (type: string): boolean => elementsOf(type).some((held) => held.type.startsWith('FlowConnector'));
    const branches = inFlow.filter(
      ({ type }) => type.endsWith('[]') && !isElement(entryType(type)) && leads(entryType(type)),
    );
    expect(new Set(branches.map((one) => one.name))).toEqual(new Set(Object.keys(BRANCHES)));
    // What a start holds in the place of an element of its own.
    const held = elementsOf('FlowStart').filter(({ type }) => !type.endsWith('[]') && isElement(type));
    expect(held.map((one) => one.name).sort()).toEqual([...ACTIONS_OF_START].sort());
  });

  it('is no element of a name under which an entry of a flow says something of its own', () => {
    // So `(written)` is for a file of another form than the Metadata API has.
    const named = (all: readonly LibraryElement[], own: readonly string[]): string[] =>
      all.filter((one) => own.includes(one.name)).map((one) => one.name);
    expect(inFlow.length).toBeGreaterThan(100);
    expect(named(inFlow, OWN_OF_FLOW.step)).toEqual([]);
    expect(elementsOf('FlowConnector').map((one) => one.name)).toContain('targetReference');
    expect(named(elementsOf('FlowConnector'), OWN_OF_FLOW.way)).toEqual([]);
  });

  it('is each element of a rule and of an action that the Salesforce library declares', () => {
    const types = [...WORKFLOW_TYPES.keys()].filter((type) => type !== 'Workflow');
    expect(lists([...typesBelow(...types).values()].flat())).toEqual([...WORKFLOW_LISTS].sort());
    for (const type of types) {
      const names = elementsOf(type).map((one) => one.name);
      const table = Object.keys(WORKFLOW_TYPES.get(type) ?? {});
      expect(names, type).toEqual(expect.arrayContaining(table));
      // What the table leaves out is shown too, and only where a file has it.
      const known = ['failedMigrationToolVersion', 'fullName', 'language', 'promptTemplateVersion'];
      expect([...table, ...known], type).toEqual(expect.arrayContaining(names));
    }
  });

  it('is what names each value, so that a secret is masked', () => {
    const isValue = ({ name, type }: LibraryElement): boolean =>
      type === 'FlowElementReferenceOrValue' || (type === 'string' && /value$/i.test(name));
    const all = [...ofFlow, ...typesBelow('Workflow')].filter(([type]) => type !== 'FlowElementReferenceOrValue');
    const unnamed = all.flatMap(([type, elements]) =>
      elements
        .filter(isValue)
        .filter(({ name }) => !NAMED_BY.some(([by, of]) => of === name && elements.some((one) => one.name === by)))
        .map(({ name }) => `${type}.${name}`),
    );
    expect(unnamed.sort()).toEqual([
      // A value of an attribute, whose element says nothing else, and the name of a type.
      'FlowAttribute.value',
      'FlowDataTypeMapping.typeValue',
      // How many records are read, whether a field is shown, its size, and what a screen and a step belong to.
      'FlowRecordLookup.limit',
      'FlowRelatedRecordLookup.limit',
      'FlowScreen.stageReference',
      'FlowScreenField.isDisabled',
      'FlowScreenField.isReadOnly',
      'FlowScreenFieldStyleProperties.verticalAlignment',
      'FlowScreenFieldStyleProperties.width',
      'FlowStageStepAssignee.assignee',
      // The name of a user or a queue.
      'WorkflowFieldUpdate.lookupValue',
    ]);
  });
});
