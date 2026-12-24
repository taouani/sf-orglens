/**
 * What Salesforce does with what refers to a component that is deleted, or to a field whose data type changes
 * (`engines/rules.ts`, decision record 0122): the rules, the verdict of a reference, of a chain and of the results of
 * an answer.
 */
import { describe, expect, it } from 'vitest';
import { buildKey, parentKey, parseKey, type ComponentKey } from '../src/core/keys.ts';
import type { Reference } from '../src/core/references.ts';
import {
  FIELD_TYPES,
  judgeChain,
  judgeReference,
  judgeResults,
  RULES,
  ruleFor,
  strongest,
  VERDICTS,
  type ImpactChange,
  type Judgement,
  type VerdictRule,
} from '../src/engines/rules.ts';
import { loadAnswerKey } from './helpers/answer-key.ts';

const key = loadAnswerKey();
const DELETE: ImpactChange = { kind: 'delete' };
const TO_TEXT: ImpactChange = { kind: 'type', to: 'Text' };

type Shape = Pick<Reference, 'from' | 'toType' | 'attrs'>;
/** A reference from `from` to something of the type `toType`, named in the way `via`. */
const ref = (from: ComponentKey, toType: string, via?: string): Shape => ({
  from,
  toType,
  attrs: via === undefined ? {} : { via },
});
const member = (cls: string, name: string): ComponentKey =>
  buildKey({ type: 'ApexClass', fullName: cls, subs: [{ kind: 'method', name }] });
const element = (flow: string, name: string): ComponentKey =>
  buildKey({ type: 'Flow', fullName: flow, subs: [{ kind: 'element', name }] });
const component = (type: string, fullName: string): ComponentKey => buildKey({ type, fullName });
const lineOf = (rule: VerdictRule): string =>
  [rule.change, rule.from, rule.via ?? '(any way)', rule.to ?? '(any type)'].join(' ');

/** A component of the type of a rule: a method of a class for `Apex`. */
const fromOf = (rule: VerdictRule): ComponentKey =>
  rule.from === 'Apex' ? member('Shipper', 'ship()') : component(rule.from, 'Some_Thing');

/** The references of the key from the component of a verdict to what the change takes away, also to a part of it. */
const referencesOf = (verdict: (typeof key.changes)[number]['verdicts'][number]): Shape[] =>
  key.references
    .filter((reference) => reference.from === verdict.from)
    .filter((reference) => {
      for (let at: ComponentKey | undefined = reference.to; at !== undefined; at = parentKey(at))
        if (at === verdict.of) return true;
      return false;
    })
    .map((reference) => ref(reference.from, parseKey(reference.to).type, reference.via));

describe('the rules', () => {
  it('has one line for each change, type, way and target, each with a reason and a source', () => {
    const lines = RULES.map(lineOf);
    expect(lines.filter((line, at) => lines.indexOf(line) !== at)).toEqual([]);
    for (const rule of RULES) {
      expect(rule.why, lineOf(rule)).toMatch(/^[A-Z].*\.$/);
      expect(rule.source, lineOf(rule)).toMatch(/^[A-Z].*\.$/);
      expect(VERDICTS, lineOf(rule)).toContain(rule.verdict);
      if (rule.unlessTo !== undefined) {
        expect(rule.change, lineOf(rule)).toBe('type');
        for (const type of rule.unlessTo) expect(FIELD_TYPES, lineOf(rule)).toContain(type);
      }
    }
  });

  it('finds each line for a reference of its own shape, so that no line is hidden behind another', () => {
    for (const rule of RULES) {
      const change: ImpactChange = rule.change === 'delete' ? DELETE : TO_TEXT;
      // A line for every way is found for a way that no other line of its type names.
      const reference = ref(fromOf(rule), rule.to ?? 'CustomField', rule.via ?? 'no-line-names-this');
      expect(ruleFor(change, reference), lineOf(rule)).toBe(rule);
      expect(judgeReference(change, reference), lineOf(rule)).toEqual({ verdict: rule.verdict, why: rule.why });
    }
  });

  it('holds every verdict of answer key v5, by the references of the key', () => {
    // The rules judge a change alone. A verdict that reads the second commit has the verdict alone as `alone`.
    const wrong: string[] = [];
    let held = 0;
    for (const change of key.changes) {
      for (const verdict of change.verdicts) {
        const retyped = change.changed.find((one) => one.component === verdict.of)?.type;
        const asked: ImpactChange = retyped === undefined ? DELETE : { kind: 'type', to: retyped.to };
        const judgements = referencesOf(verdict).map((reference) => judgeReference(asked, reference));
        held += 1;
        const found = strongest(judgements);
        if (found?.verdict !== (verdict.alone ?? verdict.verdict))
          wrong.push(
            `${change.commit}: ${verdict.from} on ${verdict.of} is ${String(found?.verdict)}: ${String(found?.why)}`,
          );
      }
    }
    expect(wrong).toEqual([]);
    // Two of them are of the flows that run the quick action and send the outbound message that the commit
    // `delete-configuration` deletes (decision record 0164), and six of the page layout of the invoice: it shows
    // the field whose type `change-type` changes, the amount `delete-schema` deletes, and the four fields of the
    // commit `layout-fields` (decision record 0228). One is `unknown`, that of the profile that assigns the layout.
    expect(held).toBe(138);
  });

  it('names the lines of which the key holds no case: each is held by the case of its own shape above', () => {
    const used = new Set<VerdictRule>();
    for (const change of key.changes) {
      for (const verdict of change.verdicts) {
        const retyped = change.changed.find((one) => one.component === verdict.of)?.type;
        const asked: ImpactChange = retyped === undefined ? DELETE : { kind: 'type', to: retyped.to };
        for (const reference of referencesOf(verdict)) {
          const rule = ruleFor(asked, reference);
          if (rule !== undefined) used.add(rule);
        }
      }
    }
    // What Apex names in other ways, what a muting permission set mutes, and a change of type of a field that Apex
    // names in a search or by a token, or that a permission set grants: the fixture project deletes or changes no
    // component that is named so. The application is deleted with its page and with its tab, and the email template
    // with the Visualforce component it holds, so they have no verdict. No commit deletes a picklist field whose values
    // a record type lists.
    expect(RULES.filter((rule) => !used.has(rule)).map(lineOf)).toEqual([
      'delete Apex sosl (any type)',
      'delete Apex new (any type)',
      'delete Apex dml (any type)',
      'delete Apex declaration (any type)',
      'delete EmailTemplate tag (any type)',
      'delete CustomApplication action-override FlexiPage',
      'delete CustomApplication tab (any type)',
      'delete RecordType listed-field (any type)',
      'delete MutingPermissionSet permission (any type)',
      'type Apex sosl (any type)',
      'type Apex token (any type)',
      'type PermissionSet permission (any type)',
      'type MutingPermissionSet permission (any type)',
    ]);
  });

  it('gives each line of which the key holds no case the verdict written here, not read from the table', () => {
    const apex = member('Shipper', 'ship()');
    const cases: readonly (readonly [ImpactChange, Shape])[] = [
      // Salesforce compiles Apex and keeps what it names, also in a search, a `new`, a call, DML and a declaration.
      [DELETE, ref(apex, 'CustomObject', 'sosl')],
      [DELETE, ref(apex, 'ApexClass', 'new')],
      [DELETE, ref(apex, 'ApexClass', 'call')],
      [DELETE, ref(apex, 'CustomObject', 'dml')],
      [DELETE, ref(apex, 'ApexClass', 'declaration')],
      // An application does not let its Lightning page go, and lets its tab go (decision record 0162). Nothing
      // covers the object it assigns the page for.
      [DELETE, ref(component('CustomApplication', 'Shipping'), 'FlexiPage', 'action-override')],
      [DELETE, ref(component('CustomApplication', 'Shipping'), 'CustomTab', 'tab')],
      [DELETE, ref(component('CustomApplication', 'Shipping'), 'CustomObject', 'action-override')],
      // A Visualforce email template does not let the component it holds go (run 55, decision record 0163).
      [DELETE, ref(component('EmailTemplate', 'Shipping/Shipping_Note'), 'ApexComponent', 'tag')],
      // A page layout lets a field go: one it shows, one a related list is sorted by, the lookup field that makes
      // a related list, and one whose record it shows (decision record 0228). The key holds a case of each as well.
      [DELETE, ref(component('Layout', 'Parcel__c-Parcel Layout'), 'CustomField', 'listed-field')],
      [DELETE, ref(component('Layout', 'Parcel__c-Parcel Layout'), 'CustomField', 'sort')],
      [DELETE, ref(component('Layout', 'Parcel__c-Parcel Layout'), 'CustomField', 'related-list')],
      [DELETE, ref(component('Layout', 'Parcel__c-Parcel Layout'), 'CustomField', 'related-record')],
      // A record type loses the values of a picklist field with the field (decision record 0236).
      [DELETE, ref(component('RecordType', 'Parcel__c.Heavy'), 'CustomField', 'listed-field')],
      // What a muting permission set mutes goes with what it names.
      [DELETE, ref(component('MutingPermissionSet', 'No_Shipping'), 'CustomField', 'permission')],
      // Salesforce does not change the type of a field Apex names in a search or by a token.
      [TO_TEXT, ref(apex, 'CustomField', 'sosl')],
      [TO_TEXT, ref(apex, 'CustomField', 'token')],
      // A page layout shows a field whatever its type. The key holds a case of it as well.
      [TO_TEXT, ref(component('Layout', 'Parcel__c-Parcel Layout'), 'CustomField', 'listed-field')],
      // A permission on a field stays when its type changes, and so does what a muting permission set mutes.
      [TO_TEXT, ref(component('PermissionSet', 'Shipping'), 'CustomField', 'permission')],
      [TO_TEXT, ref(component('MutingPermissionSet', 'No_Shipping'), 'CustomField', 'permission')],
    ];
    expect(
      cases.map(([change, reference]) => {
        const rule = ruleFor(change, reference);
        return [rule === undefined ? 'no line' : lineOf(rule), judgeReference(change, reference).verdict];
      }),
    ).toEqual([
      ['delete Apex sosl (any type)', 'refused'],
      ['delete Apex new (any type)', 'refused'],
      ['delete Apex call (any type)', 'refused'],
      ['delete Apex dml (any type)', 'refused'],
      ['delete Apex declaration (any type)', 'refused'],
      ['delete CustomApplication action-override FlexiPage', 'refused'],
      ['delete CustomApplication tab (any type)', 'reached'],
      ['no line', 'unknown'],
      ['delete EmailTemplate tag (any type)', 'refused'],
      ['delete Layout listed-field (any type)', 'reached'],
      ['delete Layout sort (any type)', 'reached'],
      ['delete Layout related-list (any type)', 'reached'],
      ['delete Layout related-record (any type)', 'reached'],
      ['delete RecordType listed-field (any type)', 'reached'],
      ['delete MutingPermissionSet permission (any type)', 'reached'],
      ['type Apex sosl (any type)', 'refused'],
      ['type Apex token (any type)', 'refused'],
      ['type Layout listed-field (any type)', 'reached'],
      ['type PermissionSet permission (any type)', 'reached'],
      ['type MutingPermissionSet permission (any type)', 'reached'],
    ]);
  });
});

describe('the verdict of a reference', () => {
  it('takes the line with the target before the line with the way, and that before the line for every way', () => {
    const bundle = component('AuraDefinitionBundle', 'invoicePanel');
    expect(judgeReference(DELETE, ref(bundle, 'ApexClass', 'attribute')).verdict).toBe('refused');
    expect(judgeReference(DELETE, ref(bundle, 'CustomField', 'attribute')).verdict).toBe('breaks');
    // No line covers an attribute that names an object.
    expect(judgeReference(DELETE, ref(bundle, 'CustomObject', 'attribute'))).toEqual({
      verdict: 'unknown',
      why: 'No rule covers how AuraDefinitionBundle names CustomObject ("attribute").',
    });
    const flow = element('Invoice_Review', 'Decide');
    // A flow that runs a batch job has no line of its own, so the line of a flow for every way holds (decision record
    // 0222). An outbound message it sends has one.
    expect(judgeReference(DELETE, ref(flow, 'BatchProcessJobDefinition', 'action')).verdict).toBe('refused');
    expect(judgeReference(DELETE, ref(flow, 'WorkflowOutboundMessage', 'action')).verdict).toBe('breaks');
    expect(judgeReference(DELETE, ref(flow, 'CustomField', 'text')).verdict).toBe('breaks');
    expect(judgeReference(DELETE, ref(flow, 'CustomField', 'formula')).verdict).toBe('refused');
    expect(judgeReference(DELETE, ref(flow, 'CustomField')).verdict).toBe('refused');
  });

  it('judges the static resources, the data source, the objects and the comments of an Aura component (decision record 0195)', () => {
    const bundle = component('AuraDefinitionBundle', 'lantern');
    // As every name of an expression and of a string of the JavaScript.
    expect(judgeReference(DELETE, ref(bundle, 'StaticResource', 'merge-field')).verdict).toBe('refused');
    expect(judgeReference(DELETE, ref(bundle, 'StaticResource', 'text')).verdict).toBe('breaks');
    // No line covers the design and the comments.
    expect(
      (
        [
          ['ApexClass', 'datasource'],
          ['CustomObject', 'target'],
          ['CustomLabel', 'comment'],
        ] as const
      ).map(([to, via]) => judgeReference(DELETE, ref(bundle, to, via))),
    ).toEqual([
      { verdict: 'unknown', why: 'No rule covers how AuraDefinitionBundle names ApexClass ("datasource").' },
      { verdict: 'unknown', why: 'No rule covers how AuraDefinitionBundle names CustomObject ("target").' },
      { verdict: 'unknown', why: 'No rule covers how AuraDefinitionBundle names CustomLabel ("comment").' },
    ]);
  });

  it('judges nothing of the bundle of the tokens an Aura component uses (decision record 0199)', () => {
    const bundle = component('AuraDefinitionBundle', 'lantern');
    expect(judgeReference(DELETE, ref(bundle, 'AuraDefinitionBundle', 'style'))).toEqual({
      verdict: 'unknown',
      why: 'No rule covers how AuraDefinitionBundle names AuraDefinitionBundle ("style").',
    });
  });

  it('judges nothing of the asset file that the body of an email template names (decision record 0229)', () => {
    const template = component('EmailTemplate', 'Notices/Overdue');
    expect(judgeReference(DELETE, ref(template, 'ContentAsset', 'address'))).toEqual({
      verdict: 'unknown',
      why: 'No rule covers how EmailTemplate names ContentAsset ("address").',
    });
    // A merge field and a component of a Visualforce template are judged as before.
    expect(judgeReference(DELETE, ref(template, 'CustomField', 'merge-field')).verdict).toBe('breaks');
    expect(judgeReference(DELETE, ref(template, 'ApexComponent', 'tag')).verdict).toBe('refused');
  });

  it('judges nothing of the component that a selector of a style sheet names (decision record 0225)', () => {
    const card = component('LightningComponentBundle', 'card');
    expect(judgeReference(DELETE, ref(card, 'LightningComponentBundle', 'selector'))).toEqual({
      verdict: 'unknown',
      why: 'No rule covers how LightningComponentBundle names LightningComponentBundle ("selector").',
    });
    // The tag of a template and the import of a module or a style sheet are judged as before.
    expect(judgeReference(DELETE, ref(card, 'LightningComponentBundle', 'tag')).verdict).toBe('refused');
    expect(judgeReference(DELETE, ref(card, 'LightningComponentBundle', 'import')).verdict).toBe('refused');
  });

  it('lets a field go from a page layout, and judges nothing else a layout names (decision record 0228)', () => {
    const layout = component('Layout', 'Invoice__c-Invoice Layout');
    // A field a section, a compact view or a related list shows, the field a related list is sorted by, the lookup
    // field that makes a related list, and a lookup field whose record the layout shows.
    expect(
      ['listed-field', 'sort', 'related-list', 'related-record'].map((via) =>
        judgeReference(DELETE, ref(layout, 'CustomField', via)),
      ),
    ).toEqual([
      { verdict: 'reached', why: 'A page layout shows it, and Salesforce takes it off the layout.' },
      {
        verdict: 'reached',
        why: 'A related list of a page layout is sorted by it, and Salesforce takes it off the layout.',
      },
      { verdict: 'reached', why: 'A page layout shows the related list it makes, and the list goes with it.' },
      {
        verdict: 'reached',
        why: 'A page layout shows the record it leads to, and Salesforce takes it off the layout.',
      },
    ]);
    // A button, a quick action, a page, an s-control and a canvas app: no line.
    expect(
      (
        [
          ['WebLink', 'button'],
          ['QuickAction', 'action'],
          ['ApexPage', 'layout-item'],
          ['Scontrol', 'layout-item'],
          ['ConnectedApp', 'layout-item'],
        ] as const
      ).map(([to, via]) => judgeReference(DELETE, ref(layout, to, via))),
    ).toEqual([
      { verdict: 'unknown', why: 'No rule covers how Layout names WebLink ("button").' },
      { verdict: 'unknown', why: 'No rule covers how Layout names QuickAction ("action").' },
      { verdict: 'unknown', why: 'No rule covers how Layout names ApexPage ("layout-item").' },
      { verdict: 'unknown', why: 'No rule covers how Layout names Scontrol ("layout-item").' },
      { verdict: 'unknown', why: 'No rule covers how Layout names ConnectedApp ("layout-item").' },
    ]);
    // A change of type: the layout shows the field as before, and nothing is said of a sort or of a lookup field.
    expect(judgeReference(TO_TEXT, ref(layout, 'CustomField', 'listed-field'))).toEqual({
      verdict: 'reached',
      why: 'A page layout shows the field whatever its type.',
    });
    expect(judgeReference(TO_TEXT, ref(layout, 'CustomField', 'sort')).verdict).toBe('unknown');
    expect(judgeReference(TO_TEXT, ref(layout, 'CustomField', 'related-list')).verdict).toBe('unknown');
    // A field whose record a layout shows has to stay one that leads to a record.
    expect(judgeReference(TO_TEXT, ref(layout, 'CustomField', 'related-record')).verdict).toBe('unknown');
  });

  it('takes a class, a trigger and every part of one as Apex', () => {
    expect(judgeReference(DELETE, ref(component('ApexClass', 'Shipper'), 'ApexClass', 'declaration')).verdict).toBe(
      'refused',
    );
    expect(
      judgeReference(DELETE, ref(component('ApexTrigger', 'ParcelTrigger'), 'CustomObject', 'declaration')).verdict,
    ).toBe('refused');
    expect(judgeReference(DELETE, ref(member('Shipper', 'ship()'), 'CustomField', 'text')).verdict).toBe('breaks');
  });

  it('gives unknown where no line covers the reference, and says how it names its target', () => {
    // A list view is of no type a line names.
    const view = component('ListView', 'Invoice__c.Late');
    expect(judgeReference(DELETE, ref(view, 'CustomField', 'listed-field'))).toEqual({
      verdict: 'unknown',
      why: 'No rule covers how ListView names CustomField ("listed-field").',
    });
    expect(judgeReference(DELETE, ref(view, 'CustomField'))).toEqual({
      verdict: 'unknown',
      why: 'No rule covers how ListView names CustomField.',
    });
    // A line of a delete says nothing of a change of type.
    const reportType = component('ReportType', 'Invoices');
    expect(judgeReference(DELETE, ref(reportType, 'CustomField', 'listed-field')).verdict).toBe('reached');
    expect(judgeReference(TO_TEXT, ref(reportType, 'CustomField', 'listed-field')).verdict).toBe('unknown');
  });

  it('gives unknown for a change of type to a type that a line does not hold for', () => {
    const rule = component('WorkflowRule', 'Invoice__c.Remind');
    const task = component('WorkflowTask', 'Invoice__c.Follow_Up');
    for (const from of [rule, task]) {
      expect(judgeReference(TO_TEXT, ref(from, 'CustomField', 'time')).verdict).toBe('refused');
      expect(judgeReference({ kind: 'type', to: 'Number' }, ref(from, 'CustomField', 'time')).verdict).toBe('refused');
      for (const to of ['Date', 'DateTime'])
        expect(judgeReference({ kind: 'type', to }, ref(from, 'CustomField', 'time'))).toEqual({
          verdict: 'unknown',
          why: `No rule says what Salesforce does here for the type ${to}.`,
        });
    }
  });
});

describe('the strongest of judgements', () => {
  const of = (verdict: Judgement['verdict'], why: string = verdict): Judgement => ({ verdict, why });

  it('orders refused, breaks, unknown and reached', () => {
    expect(VERDICTS).toEqual(['refused', 'breaks', 'unknown', 'reached']);
    expect(strongest([of('reached'), of('unknown')])?.verdict).toBe('unknown');
    expect(strongest([of('reached'), of('unknown'), of('breaks')])?.verdict).toBe('breaks');
    expect(strongest([of('breaks'), of('refused'), of('reached')])?.verdict).toBe('refused');
  });

  it('keeps the first of equal ones, and has none of none', () => {
    expect(strongest([of('breaks', 'first'), of('breaks', 'second')])?.why).toBe('first');
    expect(strongest([])).toBeUndefined();
  });
});

describe('the verdict of a chain', () => {
  const nearer = (verdict: Judgement['verdict']): Judgement => ({ verdict, why: 'nearer' });

  it('is reached behind what Salesforce refuses the change for, and behind what still works', () => {
    expect(judgeChain(nearer('refused'), 'calls')).toEqual({
      verdict: 'reached',
      why: 'Salesforce refuses the change because of what this refers to.',
    });
    expect(judgeChain(nearer('reached'), 'reads')).toEqual({
      verdict: 'reached',
      why: 'What it refers to still works.',
    });
  });

  it('breaks behind what breaks only where it runs it', () => {
    expect(judgeChain(nearer('breaks'), 'calls')).toEqual({ verdict: 'breaks', why: 'What it runs breaks.' });
    expect(judgeChain(nearer('breaks'), 'references')).toEqual({
      verdict: 'unknown',
      why: 'What it refers to breaks, and no rule says what that does to it.',
    });
  });

  it('breaks behind what breaks where its markup holds it, and behind nothing else that a tag names', () => {
    expect(judgeChain(nearer('breaks'), 'references', 'tag')).toEqual({
      verdict: 'breaks',
      why: 'Its markup holds a component that breaks.',
    });
    // What it runs is said first.
    expect(judgeChain(nearer('breaks'), 'calls', 'tag').why).toBe('What it runs breaks.');
    // Any other way of naming it says nothing: a component that another one extends, or an event it handles.
    expect(judgeChain(nearer('breaks'), 'references', 'attribute').verdict).toBe('unknown');
    expect(judgeChain(nearer('refused'), 'references', 'tag').verdict).toBe('reached');
    expect(judgeChain(nearer('reached'), 'references', 'tag').verdict).toBe('reached');
    expect(judgeChain(nearer('unknown'), 'references', 'tag').verdict).toBe('unknown');
  });

  it('is unknown behind what no rule says of', () => {
    expect(judgeChain(nearer('unknown'), 'calls')).toEqual({
      verdict: 'unknown',
      why: 'No rule says what the change does to what it refers to.',
    });
  });
});

describe('the verdicts of the results of an answer', () => {
  const FIELD = component('CustomField', 'Parcel__c.Weight__c');
  const SHIPPER = component('ApexClass', 'Shipper');
  const SHIP = member('Shipper', 'ship()');
  const PRICE = member('Shipper', 'price()');
  const LOOKUP = member('Shipper', 'lookup()');
  const CALLER = member('Dispatch', 'run()');
  const DISPATCH = component('ApexClass', 'Dispatch');
  const READER = member('Reader', 'read()');
  const TEMPLATE = component('EmailTemplate', 'Billing/Parcel_Sent');
  const ALERT = component('WorkflowAlert', 'Parcel__c.Sent');
  const FLOW = component('Flow', 'Ship_Parcel');
  const DECIDE = element('Ship_Parcel', 'Decide');

  type Kind = Reference['kind'];
  const result = (at: ComponentKey, depth: number, from: ComponentKey, to: ComponentKey, kind: Kind = 'reads') => ({
    key: at,
    depth,
    reference: { from, to, kind },
  });

  it('judges a result by its own references to what the change takes away, the strongest of them', () => {
    const verdicts = judgeResults(
      DELETE,
      [result(SHIP, 1, SHIP, FIELD), result(TEMPLATE, 1, TEMPLATE, FIELD)],
      new Map([
        [SHIP, [ref(SHIP, 'CustomField', 'text'), ref(SHIP, 'CustomField', 'soql')]],
        [TEMPLATE, [ref(TEMPLATE, 'CustomField', 'merge-field')]],
      ]),
    );
    expect(verdicts.get(SHIP)?.verdict).toBe('refused');
    expect(verdicts.get(TEMPLATE)?.verdict).toBe('breaks');
  });

  it('judges a result further away by the result it is found through', () => {
    const verdicts = judgeResults(
      DELETE,
      [
        result(SHIP, 1, SHIP, FIELD),
        result(PRICE, 1, PRICE, FIELD),
        result(TEMPLATE, 1, TEMPLATE, FIELD),
        result(CALLER, 2, CALLER, PRICE, 'calls'),
        result(READER, 2, READER, SHIP, 'calls'),
        result(ALERT, 2, ALERT, TEMPLATE, 'references'),
        result(LOOKUP, 3, LOOKUP, CALLER, 'calls'),
      ],
      new Map([
        [SHIP, [ref(SHIP, 'CustomField', 'field')]],
        [PRICE, [ref(PRICE, 'CustomField', 'text')]],
        [TEMPLATE, [ref(TEMPLATE, 'CustomField', 'merge-field')]],
      ]),
    );
    expect(Object.fromEntries([...verdicts].map(([at, judged]) => [at, judged.verdict]))).toEqual({
      [SHIP]: 'refused',
      [PRICE]: 'breaks',
      [TEMPLATE]: 'breaks',
      // It runs a method that breaks.
      [CALLER]: 'breaks',
      // The change is not made, because Salesforce refuses it for the method this calls.
      [READER]: 'reached',
      // It sends a template that breaks, and no rule says what that does to the alert.
      [ALERT]: 'unknown',
      [LOOKUP]: 'breaks',
    });
    expect(verdicts.get(LOOKUP)?.why).toBe('What it runs breaks.');
  });

  it('judges a class and a flow beside their members and elements by the strongest of them and of their own references', () => {
    const verdicts = judgeResults(
      DELETE,
      [
        result(SHIP, 1, SHIP, FIELD),
        result(PRICE, 1, PRICE, FIELD),
        result(SHIPPER, 1, SHIP, FIELD),
        result(DECIDE, 1, DECIDE, FIELD),
        result(FLOW, 1, DECIDE, FIELD),
        result(CALLER, 2, CALLER, PRICE, 'calls'),
        result(DISPATCH, 2, CALLER, PRICE, 'calls'),
      ],
      new Map([
        [SHIP, [ref(SHIP, 'CustomField', 'text')]],
        [PRICE, [ref(PRICE, 'CustomField', 'soql')]],
        [DECIDE, [ref(DECIDE, 'CustomField', 'text')]],
        [FLOW, [ref(FLOW, 'CustomField', 'formula')]],
      ]),
    );
    // The class holds a method Salesforce refuses the delete for, though it was brought by the one that breaks.
    expect(verdicts.get(SHIPPER)?.verdict).toBe('refused');
    // The flow names the field in a formula of its own, beside an element that compares a text with it.
    expect(verdicts.get(FLOW)?.verdict).toBe('refused');
    expect(verdicts.get(DECIDE)?.verdict).toBe('breaks');
    expect(verdicts.get(CALLER)?.verdict).toBe('reached');
    expect(verdicts.get(DISPATCH)).toEqual(verdicts.get(CALLER));
  });

  it('judges a result that its level found in several ways by the strongest of them', () => {
    const results = [
      result(SHIP, 1, SHIP, FIELD),
      result(PRICE, 1, PRICE, FIELD),
      // The walk keeps the way through the method Salesforce refuses the delete for, which is more certain.
      result(CALLER, 2, CALLER, SHIP, 'calls'),
    ];
    const direct = new Map([
      [SHIP, [ref(SHIP, 'CustomField', 'field')]],
      [PRICE, [ref(PRICE, 'CustomField', 'text')]],
    ]);
    // By the way it is found alone, the change is not made.
    expect(judgeResults(DELETE, results, direct).get(CALLER)?.verdict).toBe('reached');
    // It also runs the method that breaks, so it breaks: a way that still works hides none that breaks.
    const ways = new Map([
      [
        CALLER,
        [
          { to: PRICE, kind: 'calls' as const },
          { to: SHIP, kind: 'calls' as const },
        ],
      ],
    ]);
    expect(judgeResults(DELETE, results, direct, { ways }).get(CALLER)).toEqual({
      verdict: 'breaks',
      why: 'What it runs breaks.',
    });
  });

  it('judges what refers to the flow of an element or to the constructor of an initialiser as behind what still works', () => {
    const CALLING = component('Flow', 'Dispatch_Parcel');
    const MAKER = member('Maker', 'make()');
    const CONSTRUCTOR = buildKey({
      type: 'ApexClass',
      fullName: 'Shipper',
      subs: [{ kind: 'ctor', name: '()' }],
    });
    const results = [result(CALLING, 1, CALLING, FLOW, 'calls'), result(MAKER, 1, MAKER, CONSTRUCTOR, 'calls')];
    // The flow and the constructor take nothing away: Salesforce saves them without the element and the initialiser.
    const verdicts = judgeResults(DELETE, results, new Map(), { brought: [FLOW, CONSTRUCTOR] });
    expect(verdicts.get(CALLING)).toEqual({ verdict: 'reached', why: 'What it refers to still works.' });
    expect(verdicts.get(MAKER)).toEqual({ verdict: 'reached', why: 'What it refers to still works.' });
    // Without them nothing says how they refer.
    expect(judgeResults(DELETE, results, new Map()).get(CALLING)?.verdict).toBe('unknown');
  });

  it('judges a class that a later level found by a reference of its own by the members it holds as well', () => {
    const BASE = component('ApexClass', 'Base');
    const verdicts = judgeResults(
      DELETE,
      [
        result(BASE, 1, BASE, FIELD),
        result(SHIP, 1, SHIP, FIELD),
        // The class was found beside its method first, and its own reference to the class it extends found it later.
        result(SHIPPER, 2, SHIPPER, BASE, 'extends'),
      ],
      new Map([
        [BASE, [ref(BASE, 'CustomField', 'text')]],
        [SHIP, [ref(SHIP, 'CustomField', 'field')]],
      ]),
    );
    // Behind the class it extends, it is not reached: its method names the field in code.
    expect(verdicts.get(SHIPPER)).toEqual(verdicts.get(SHIP));
    expect(verdicts.get(SHIPPER)?.verdict).toBe('refused');
  });

  it('gives unknown to a result that nothing says how it refers', () => {
    const verdicts = judgeResults(DELETE, [result(SHIP, 1, SHIP, FIELD), result(SHIPPER, 1, SHIP, FIELD)], new Map());
    expect(verdicts.get(SHIP)).toEqual({
      verdict: 'unknown',
      why: 'Nothing says how it refers to what the change takes away.',
    });
    expect(verdicts.get(SHIPPER)?.verdict).toBe('unknown');
  });

  it('takes a change of type to a date as no rule of time says', () => {
    const remind = component('WorkflowRule', 'Parcel__c.Remind');
    const verdicts = judgeResults(
      { kind: 'type', to: 'DateTime' },
      [result(remind, 1, remind, FIELD)],
      new Map([[remind, [ref(remind, 'CustomField', 'time')]]]),
    );
    expect(verdicts.get(remind)?.verdict).toBe('unknown');
  });
});
