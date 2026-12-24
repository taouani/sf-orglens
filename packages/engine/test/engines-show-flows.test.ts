/**
 * What is inside a flow and a file of workflow rules (decision record 0243), read from files that a test writes: the
 * forms the fixture project does not have.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { buildKey } from '../src/core/keys.ts';
import { showComponent } from '../src/engines/show.ts';
import { BRANCHES, FLOW_LISTS, WAYS } from '../src/engines/view-flows.ts';
import { WORKFLOW_LISTS, WORKFLOW_TYPES } from '../src/engines/view-workflows.ts';
import type { ComponentToShow, ComponentView, ShownItem } from '../src/engines/view.ts';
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

describe('the elements of a flow', () => {
  it('are in the order they run, and those that nothing leads to come last', () => {
    const view = flow([
      element('assignments', 'Astray', to('Last')),
      element('assignments', 'Last'),
      element('assignments', 'Mark', to('Each')),
      element('decisions', 'Pick', to('Last', 'defaultConnector'), `<rules><name>One</name>${to('Each')}</rules>`),
      element('loops', 'Each', to('Mark', 'nextValueConnector'), to('Last', 'noMoreValuesConnector')),
      element('recordUpdates', 'Save', to('Pick'), to('Failed', 'faultConnector')),
      element('screens', 'Failed'),
      `<start>${to('Save')}</start>`,
    ]);
    expect(order(view)).toEqual(['flow-start', 'Save', 'Pick', 'Each', 'Mark', 'Last', 'Failed', 'Astray?']);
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
    const way = (kind: string, target: string | null, name: string | null = null, label: string | null = null) => ({
      way: kind,
      name,
      label,
      to: target,
    });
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
      way('timeout', 'Bare'),
      way('next', 'Sorry'),
      way('fault', 'Sorry'),
    ]);
    expect(ways(view, 'Sorry')).toEqual([]);
    expect(ways(view, 'flow-start')).toEqual([way('next', 'Pick'), way('path', 'Bare', 'Later', 'Much later')]);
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
    const lines = [
      element('variables', 'Api_Token', `<dataType>String</dataType>${value}`),
      element(
        'assignments',
        'Set',
        `<assignmentItems><assignToReference>Api_Token</assignToReference>${value}</assignmentItems>`,
      ),
      element('actionCalls', 'Call', `<inputParameters><name>password</name>${value}</inputParameters>`),
    ];
    for (const view of [flow(lines), flow(lines, 'Api_Token'), flow(lines, 'Set'), flow(lines, 'Call')]) {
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
      '<send><fullName>Post</fullName><action>DraftArticle</action></send>',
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
    expect(entries(view, 'send')).toEqual([{ line: 6, name: 'Post', action: 'DraftArticle' }]);
    expect(said(view.elements)).toEqual(['surprise=new']);

    const alone = show(2);
    expect(saying(alone.attributes)).toEqual(late);
    expect(alone).toMatchObject({ file: RULES, line: 4, sections: [], elements: [] });
    expect(saying(show(1).attributes)).toEqual({ field: 'Hatch__c', literalValue: 'x' });
  });
});

describe('what the views of flows and workflow rules know of the file', () => {
  const library = createRequire(import.meta.url).resolve('@salesforce/source-deploy-retrieve');
  const declared = readFileSync(
    createRequire(library).resolve('@salesforce/types/metadata').replace(/\.js$/, '.d.ts'),
    'utf8',
  );
  /** The elements of a type as the Salesforce library declares them, with those of the types it is made of. */
  const elementsOf = (type: string): { readonly name: string; readonly type: string }[] => {
    const [, bases = '', block = ''] =
      new RegExp(`^export type ${type} = ([\\w& ]*?)(?: & )?(?:\\{\\n([\\s\\S]*?)\\n\\})?;$`, 'm').exec(declared) ?? [];
    return [
      ...bases
        .split('&')
        .flatMap((base) => (base.trim() === '' || base.trim() === type ? [] : elementsOf(base.trim()))),
      ...[...block.matchAll(/^ {4}(\w+)\??: (.+);$/gm)].map(([, name = '', of = '']) => ({ name, type: of })),
    ];
  };
  /** The elements of a type and of every type in it. */
  const below = (type: string, seen = new Set<string>()): { readonly name: string; readonly type: string }[] => {
    if (seen.has(type)) return [];
    seen.add(type);
    return elementsOf(type).flatMap((one) => [one, ...below(one.type.replace(/\[\]$/, ''), seen)]);
  };
  const lists = (all: readonly { readonly name: string; readonly type: string }[]): string[] =>
    [...new Set(all.filter((one) => one.type.endsWith('[]')).map((one) => one.name))].sort();

  it('is each list and each way of a flow that the Salesforce library declares', () => {
    const all = below('Flow');
    expect(lists(all)).toEqual([...FLOW_LISTS].sort());
    // No element is a list in one place and none in another.
    expect(all.filter((one) => FLOW_LISTS.has(one.name) && !one.type.endsWith('[]'))).toEqual([]);
    const connectors = all.filter((one) => /^FlowConnector\b/.test(one.type)).map((one) => one.name);
    expect(new Set(connectors)).toEqual(new Set(Object.keys(WAYS)));
    // An entry of a list that has a connector is a branch.
    const branches = all.filter(
      (one) =>
        one.type.endsWith('[]') &&
        !elementsOf(one.type.slice(0, -2)).some((held) => held.name === 'locationX') &&
        elementsOf(one.type.slice(0, -2)).some((held) => held.type === 'FlowConnector'),
    );
    expect(new Set(branches.map((one) => one.name))).toEqual(new Set(Object.keys(BRANCHES)));
  });

  it('is each element of a rule and of an action that the Salesforce library declares', () => {
    const inParts = [...WORKFLOW_TYPES.keys()].filter((type) => type !== 'Workflow').flatMap((type) => below(type));
    expect(lists(inParts)).toEqual([...WORKFLOW_LISTS].sort());
    for (const [type, table] of WORKFLOW_TYPES) {
      if (type === 'Workflow') continue;
      const names = elementsOf(type).map((one) => one.name);
      expect(names, type).toEqual(expect.arrayContaining(Object.keys(table)));
      // What the table leaves out is shown too, and only where a file has it.
      const left = names.filter((name) => !(name in table));
      const known = ['failedMigrationToolVersion', 'fullName', 'language', 'promptTemplateVersion'];
      expect(known, type).toEqual(expect.arrayContaining(left));
    }
  });
});
