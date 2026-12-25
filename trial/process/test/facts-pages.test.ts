/**
 * Pages and components as starts: the methods a Visualforce page names in its actions, the methods a Lightning component
 * calls, which holds which, what is written with no Apex, and who can open each. Then what Apex publishes and what it
 * starts by a name it does not write out.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { reachFrom, startsOf, type ApexReach, type ApexStart } from '../src/facts/apex-graph.ts';
import { linksFrom, readFacts, type ProjectFacts } from '../src/facts/facts.ts';
import { openSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, remove } from './helpers.ts';
import { flowOn, madeProject, objectFiles, picklist, WAIVER, xml, type MadeProject } from './made.ts';

const key = (text: string): ComponentKey => text as ComponentKey;
const short = (one: string): string => one.replace(/^\w+:/, '');
const opened = (facts: ProjectFacts): ApexStart[] =>
  startsOf(facts.apex).filter(({ by }) => by === 'page' || by === 'component');
const methodsOf = ({ screen }: ApexStart): string[] => (screen?.methods ?? []).map(({ method }) => short(method));
const effectsOf = ({ effects }: ApexReach): string[] =>
  effects
    .map(({ object, events, published, fields }) => {
      const set = fields.map(
        ({ path, values }) => `${path}=${values.map((one) => ('text' in one ? one.text : one.is)).join('|')}`,
      );
      return `${short(object ?? 'no object')} ${published ? 'publish' : events.join('+')}: ${set.sort().join(', ')}`;
    })
    .sort();
const counted = ({ unknowns }: ProjectFacts, prefix: RegExp): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const { kind, what, place } of unknowns) {
    if (prefix.test(place.component)) counts[`${kind} ${what}`] = (counts[`${kind} ${what}`] ?? 0) + 1;
  }
  return counts;
};

describe('the projects for development', () => {
  let root = '';
  let waiver: ProjectFacts;
  let billing: ProjectFacts;
  beforeAll(async () => {
    ({ root } = await developmentWorkspace());
    const read = (source: string): ProjectFacts => {
      const snapshot = openSnapshot(root, source);
      try {
        return readFacts(snapshot);
      } finally {
        snapshot.close();
      }
    };
    waiver = read('waiver-sfdx');
    billing = read('billing-sfdx');
  }, 120_000);
  afterAll(() => {
    remove(root);
  });

  it('starts at the page that lodges a dispute, with the method its button names and who can open it', () => {
    const [page, more] = opened(waiver);
    expect(more).toBeUndefined();
    expect(page?.screen?.label).toBe('Lodge a dispute');
    expect([page?.member, page?.by, page?.screen?.who]).toEqual([
      'ApexPage:lodge_a_dispute',
      'page',
      { permissionSets: 1 },
    ]);
    expect(
      page?.screen?.methods.map(({ method, via, tier, onLoad, place }) => [
        short(method),
        via,
        tier,
        onLoad,
        place.line,
      ]),
    ).toEqual([['lodgeadisputecontroller#method:lodge()', 'action', 'probable', false, 10]]);
    // The walk from the page is the walk from its methods.
    expect(effectsOf(reachFrom(waiver.apex, key('ApexPage:lodge_a_dispute')))).toEqual([
      'dispute__c create: Dispute_Status__c=Lodged',
    ]);
  });

  it('starts at the two components that pay an invoice, and not at what they hold or at a page that only shows', () => {
    const starts = opened(billing);
    expect(starts.map(({ member, by }) => [short(member), by])).toEqual([
      ['invoicepanel', 'component'],
      ['invoicesummary', 'component'],
    ]);
    for (const one of starts) {
      expect(methodsOf(one).sort()).toEqual([
        'invoicecontroller#method:pay(id)',
        'invoicecontroller#method:recentinvoices(id)',
      ]);
      expect(one.screen?.holds).toEqual(['LightningComponentBundle:invoicebadge']);
      // The class of the methods is open to one profile and one permission set.
      expect(one.screen?.who).toEqual({ profiles: 1, permissionSets: 1 });
    }
    const { screens } = billing.apex;
    const badge = screens.get(key('LightningComponentBundle:invoicebadge'));
    expect([badge?.outermost, badge?.heldBy.map(short)]).toEqual([false, ['invoicepanel', 'invoicesummary']]);
    // A flow shows this component, and it calls nothing.
    expect(screens.get(key('AuraDefinitionBundle:invoicenudge'))?.openedBy.map(short)).toEqual([
      'invoice_desk_actions#element:nudge_the_clerk',
    ]);
    const detail = screens.get(key('ApexPage:invoicedetail'));
    expect([detail?.object, detail?.methods, detail?.direct, detail?.who]).toEqual([
      'CustomObject:invoice__c',
      [],
      [],
      { profiles: 1, permissionSets: 1 },
    ]);
    const update = reachFrom(billing.apex, key('LightningComponentBundle:invoicesummary')).effects.filter(
      ({ object }) => object === 'CustomObject:invoice__c',
    );
    expect(update[0]?.fields.find(({ path }) => path === 'Status__c')?.values).toEqual([
      { is: 'literal', text: 'Paid' },
    ]);
  });
});

const meta = (type: string, more: Record<string, string> = {}): string => xml(type, { apiVersion: '64.0', ...more });
const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: code,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass', { status: 'Active' }),
});
const page = (name: string, markup: string): Record<string, string> => ({
  [`pages/${name}.page`]: markup,
  [`pages/${name}.page-meta.xml`]: meta('ApexPage', { label: name }),
});
const lwc = (name: string, files: Record<string, string>): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(files).map(([ending, text]) => [`lwc/${name}/${name}.${ending}`, text])),
  [`lwc/${name}/${name}.js-meta.xml`]: meta('LightningComponentBundle', { isExposed: 'true' }),
});

const FILES: Record<string, string> = {
  ...WAIVER,
  ...objectFiles('Dispute__c', { Dispute_Status__c: picklist(['Lodged', 'Settled', 'Withdrawn']) }),
  ...objectFiles(
    'Waiver_Notice__e',
    { Waiver_Kind__c: { type: 'Text', length: 40 } },
    { deploymentStatus: 'Deployed', eventType: 'StandardVolume' },
  ),
  // A page with many buttons on one extension, which takes one method from the class it extends.
  ...page(
    'Dispute_Home',
    `<apex:page standardController="Dispute__c" extensions="DisputePage" action="{!arrive}">
    <apex:include pageName="Dispute_Frame"/>
    <c:Dispute_Strip/>
    <apex:form>
        <apex:inputField value="{!Dispute__c.Dispute_Status__c}"/>
        <apex:commandButton action="{!save}" value="Save"/>
        <apex:commandButton action="{!quicksave}" value="Keep"/>
        <apex:commandButton action="{!cancel}" value="Back"/>
        <apex:commandButton action="{!settle}" value="Settle"/>
        <apex:commandLink action="{!Withdraw}" value="Withdraw"/>
        <apex:commandButton action="{!URLFOR($Action.Dispute__c.List)}" value="All"/>
        <apex:commandButton action="{!gone}" value="Gone"/>
    </apex:form>
    <script>
        // The page knows it by an expression.
        Visualforce.remoting.Manager.invokeAction('{!$RemoteAction.DisputePage.tell}', function () {});
    </script>
</apex:page>
`,
  ),
  ...page(
    'Dispute_Frame',
    `<apex:page controller="LodgeADisputeController">
    <apex:form><apex:commandButton action="{!lodge}" value="Lodge it"/></apex:form>
    <script>
        var address = 'https://example.com'; Visualforce.remoting.Manager.invokeAction('LodgeADisputeController.lodge');
        Visualforce.remoting.Manager.invokeAction(address + '.lodge');
    </script>
</apex:page>
`,
  ),
  // A page whose controller the project does not hold, as one of a managed package.
  ...page(
    'Lodge_A_Dispute',
    `<apex:page controller="Billing_Controller">
    <apex:form><apex:commandButton action="{!lodge}" value="Lodge it"/></apex:form>
</apex:page>
`,
  ),
  // It called remote actions once, and only comments say so now.
  'components/Dispute_Strip.component': `<apex:component controller="DisputePageBase">
    <!-- <script>Visualforce.remoting.Manager.invokeAction('DisputePage.tell');</script> -->
    <script>
        /* Visualforce.remoting.Manager.invokeAction('DisputePage.tell'); */
        // Visualforce.remoting.Manager.invokeAction('{!$RemoteAction.DisputePage.tell}');
    </script>
    <apex:form><apex:actionFunction name="settleNow" action="{!settle}"/></apex:form>
</apex:component>
`,
  'components/Dispute_Strip.component-meta.xml': meta('ApexComponent', { label: 'Dispute strip' }),
  ...cls(
    'DisputePageBase',
    `public virtual class DisputePageBase {
    public PageReference settle() {
        update new Dispute__c(Id = null, Dispute_Status__c = 'Settled');
        return null;
    }
}
`,
  ),
  ...cls(
    'DisputePage',
    `public class DisputePage extends DisputePageBase {
    public DisputePage(ApexPages.StandardController standard) {}
    public void arrive() {}
    public PageReference withdraw() {
        Dispute__c dispute = [SELECT Id FROM Dispute__c LIMIT 1];
        dispute.Dispute_Status__c = 'Withdrawn';
        update dispute;
        return null;
    }
    @RemoteAction
    public static void tell(Id disputeId) {
        update new Dispute__c(Id = disputeId, Dispute_Status__c = 'Settled');
    }
}
`,
  ),
  ...cls(
    'LodgeADisputeController',
    `public class LodgeADisputeController {
    public PageReference lodge() {
        insert new Dispute__c(Dispute_Status__c = 'Lodged');
        return null;
    }
}
`,
  ),
  // A component that calls methods which write different objects, inside an application that only holds it.
  ...cls(
    'WaiverPanelController',
    `public with sharing class WaiverPanelController {
    @AuraEnabled(cacheable=true)
    public static List<Waiver__c> rows() {
        return [SELECT Id, Waiver_Stage__c FROM Waiver__c];
    }
    @AuraEnabled
    public static void grant(Id waiverId) {
        update new Waiver__c(Id = waiverId, Waiver_Stage__c = 'Upheld');
        EventBus.publish(new Waiver_Notice__e(Waiver_Kind__c = 'Goodwill'));
    }
    @AuraEnabled
    public static void dispute(String name) {
        insert new Dispute__c(Dispute_Status__c = 'Lodged');
        Flow.Interview.createInterview(name, new Map<String, Object>()).start();
    }
}
`,
  ),
  ...lwc('waiverPanel', {
    js: `import { LightningElement } from 'lwc';
import grant from '@salesforce/apex/WaiverPanelController.grant';
import dispute from '@salesforce/apex/WaiverPanelController.dispute';
export default class WaiverPanel extends LightningElement {
    handle() { grant({ waiverId: null }); dispute({ name: 'x' }); }
}
`,
    html: `<template><c-waiver-rows></c-waiver-rows></template>
`,
  }),
  ...lwc('waiverRows', {
    js: `import { LightningElement, wire } from 'lwc';
// import { updateRecord } from 'lightning/uiRecordApi';
import rows from '@salesforce/apex/WaiverPanelController.rows';
export default class WaiverRows extends LightningElement {
    @wire(rows) rows;
}
`,
    html: `<template></template>
`,
  }),
  'aura/waiverShell/waiverShell.app': `<aura:application extends="force:slds">
    <c:waiverPanel/>
</aura:application>
`,
  'aura/waiverShell/waiverShell.app-meta.xml': meta('AuraDefinitionBundle', { description: 'The shell' }),
  // Two components that write with no Apex.
  ...lwc('disputeForm', {
    js: `import { LightningElement } from 'lwc';
export default class DisputeForm extends LightningElement {}
`,
    html: `<template>
    <lightning-record-edit-form object-api-name="Dispute__c">
        <lightning-input-field field-name="Dispute_Status__c"></lightning-input-field>
    </lightning-record-edit-form>
</template>
`,
  }),
  ...lwc('waiverTools', {
    js: `import { LightningElement } from 'lwc';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
export default class WaiverTools extends LightningElement {
    keep(fields) { return updateRecord({ fields }); }
}
`,
    html: `<template></template>
`,
  }),
  // An Aura component that stores its record through Lightning Data Service, in its script.
  'aura/waiverCard/waiverCard.cmp': `<aura:component implements="force:hasRecordId">
    <force:recordData aura:id="record" recordId="{!v.recordId}" targetFields="{!v.waiver}" mode="EDIT"/>
</aura:component>
`,
  'aura/waiverCard/waiverCard.cmp-meta.xml': meta('AuraDefinitionBundle', { description: 'The card' }),
  'aura/waiverCard/waiverCardController.js': `({
    keep: function (component) { // Not component.find('record').deleteRecord().
        component.find('record').saveRecord($A.getCallback(function () {}));
    }
})
`,
  // Two components that only hold each other, and one of a managed package, which comes without its code.
  ...lwc('waiverLeft', {
    js: `import { LightningElement } from 'lwc';
import grant from '@salesforce/apex/WaiverPanelController.grant';
export default class WaiverLeft extends LightningElement {}
`,
    html: `<template><c-waiver-right></c-waiver-right></template>
`,
  }),
  ...lwc('waiverRight', {
    js: `import { LightningElement } from 'lwc';
export default class WaiverRight extends LightningElement {}
`,
    html: `<template><c-waiver-left></c-waiver-left></template>
`,
  }),
  ...lwc('waiverSealed', { js: '(hidden)', html: '(hidden)' }),
  'triggers/WaiverNoticeTrigger.trigger': `trigger WaiverNoticeTrigger on Waiver_Notice__e (after insert) {
    insert new Waiver__c(Waiver_Stage__c = 'Lodged');
}
`,
  'triggers/WaiverNoticeTrigger.trigger-meta.xml': meta('ApexTrigger', { status: 'Active' }),
  'flows/Waiver_Notice_Heard.flow-meta.xml': flowOn('Waiver_Notice__e', {
    triggerType: 'PlatformEvent',
    recordTriggerType: 'Create',
  }),
};

describe('a project made for the test', () => {
  let made: MadeProject;
  beforeAll(async () => {
    made = await madeProject(FILES);
  }, 120_000);
  afterAll(() => {
    made.close();
  });

  it('starts at the outermost page and component only, each with the methods of what it holds', () => {
    const starts = opened(made.facts);
    expect(starts.map(({ member, by }) => [short(member), by]).sort()).toEqual([
      ['dispute_home', 'page'],
      ['disputeform', 'component'],
      ['waivercard', 'component'],
      // Of two components that only hold each other, the first by its key stands for both.
      ['waiverleft', 'component'],
      ['waivershell', 'component'],
      ['waivertools', 'component'],
    ]);
    const right = made.facts.apex.screens.get(key('LightningComponentBundle:waiverright'));
    expect([right?.outermost, right?.methods.map(({ method }) => short(method))]).toEqual([
      false,
      ['waiverpanelcontroller#method:grant(id)'],
    ]);
    const shell = starts.find(({ member }) => member === 'AuraDefinitionBundle:waivershell');
    expect(shell?.screen?.methods.map(({ method, from }) => `${short(from)} ${short(method)}`).sort()).toEqual([
      'waiverpanel waiverpanelcontroller#method:dispute(string)',
      'waiverpanel waiverpanelcontroller#method:grant(id)',
      'waiverrows waiverpanelcontroller#method:rows()',
    ]);
    const { screens } = made.facts.apex;
    const panel = screens.get(key('LightningComponentBundle:waiverpanel'));
    expect([panel?.outermost, panel?.heldBy.map(short), panel?.holds.map(short)]).toEqual([
      false,
      ['waivershell'],
      ['waiverrows'],
    ]);
    // A component that only reads is no start of its own, and the walk from it writes nothing.
    expect(reachFrom(made.facts.apex, key('LightningComponentBundle:waiverrows')).effects).toEqual([]);
  });

  it('gives each start the line at which it is declared, below its annotations', () => {
    const { declared } = made.facts.apex;
    const at = (name: string): unknown => {
      const place = declared.get(key(name));
      return [place?.path.split('/').at(-1), place?.line];
    };
    expect(at('ApexClass:waiverpanelcontroller')).toEqual(['WaiverPanelController.cls', 1]);
    expect(at('ApexClass:disputepage#method:tell(id)')).toEqual(['DisputePage.cls', 11]);
    expect(at('ApexClass:disputepage#ctor:(apexpages.standardcontroller)')).toEqual(['DisputePage.cls', 2]);
    const places = startsOf(made.facts.apex).map(({ member, place }) => [
      short(member),
      place?.path.split('/').at(-1),
      place?.line,
    ]);
    expect(places).toContainEqual(['waivernoticetrigger', 'WaiverNoticeTrigger.trigger', 1]);
    expect(places).toContainEqual(['waiverpanelcontroller#method:grant(id)', 'WaiverPanelController.cls', 7]);
    expect(places).toContainEqual(['dispute_home', 'Dispute_Home.page', 1]);
    expect(places).toContainEqual(['waivershell', 'waiverShell.app-meta.xml', 1]);
    expect(places.filter(([, path]) => path === undefined)).toEqual([]);
  });

  it('resolves each action of a page against its extension, the class that extends and the standard controller', () => {
    const home = made.facts.apex.screens.get(key('ApexPage:dispute_home'));
    expect(home?.methods.map(({ method, from, onLoad }) => [short(from), short(method), onLoad])).toEqual([
      ['dispute_home', 'disputepage#method:arrive()', true],
      ['dispute_home', 'disputepagebase#method:settle()', false],
      ['dispute_home', 'disputepage#method:withdraw()', false],
      // The scripts of the page and of the one it includes call remote actions by their names.
      ['dispute_home', 'disputepage#method:tell(id)', false],
      ['dispute_frame', 'lodgeadisputecontroller#method:lodge()', false],
      ['dispute_frame', 'lodgeadisputecontroller#method:lodge()', false],
      ['dispute_strip', 'disputepagebase#method:settle()', false],
    ]);
    // By their keys: the Visualforce component stands before the page.
    expect(home?.holds.map(short)).toEqual(['dispute_strip', 'dispute_frame']);
    expect(home?.direct.map(({ how, object, action }) => [how, object, action])).toEqual([
      ['standard-controller', 'CustomObject:dispute__c', 'save'],
      ['standard-controller', 'CustomObject:dispute__c', 'quicksave'],
      // The script of the page it includes builds the name of a remote action, so which one it calls is not read.
      ['remoting', null, undefined],
    ]);
    expect(home?.direct.slice(-1).map(({ from, place }) => [from, place.line])).toEqual([
      ['ApexPage:dispute_frame', 5],
    ]);
    expect(effectsOf(reachFrom(made.facts.apex, key('ApexPage:dispute_home')))).toEqual([
      'dispute__c create: Dispute_Status__c=Lodged',
      // An action of a class it extends, and the remote action that its script calls.
      'dispute__c update: Dispute_Status__c=Settled',
      'dispute__c update: Dispute_Status__c=Settled',
      'dispute__c update: Dispute_Status__c=Withdrawn',
    ]);
  });

  it('tells a platform event that is published apart, and leads to the trigger and the flow it sets off', () => {
    const reach = reachFrom(made.facts.apex, key('AuraDefinitionBundle:waivershell'));
    expect(effectsOf(reach)).toEqual([
      'dispute__c create: Dispute_Status__c=Lodged',
      'waiver__c update: Waiver_Stage__c=Upheld',
      'waiver_notice__e publish: Waiver_Kind__c=Goodwill',
    ]);
    expect(reach.published.map(({ object, triggers }) => [object, triggers])).toEqual([
      ['CustomObject:waiver_notice__e', ['ApexTrigger:waivernoticetrigger']],
    ]);
    const [event] = reach.effects.filter(({ published }) => published);
    const setOff = event === undefined ? [] : linksFrom(made.facts, event).map(({ to }) => to.component);
    expect(setOff.sort()).toEqual(['ApexTrigger:waivernoticetrigger', 'Flow:waiver_notice_heard']);
  });

  it('counts what it does not read of pages, components and flows that Apex starts', () => {
    expect(counted(made.facts, /^(ApexPage|ApexComponent|Lightning|Aura)/)).toEqual({
      'element-not-read ApexPage.action of another form': 1,
      'element-not-read ApexPage.action of no known method': 1,
      'managed-package ApexPage.action of no known method': 1,
      'page-script-not-read JavaScript remoting': 1,
      'page-script-not-read record form': 1,
      'page-script-not-read script': 2,
      // The user interface API of a Lightning web component, and Lightning Data Service of an Aura component.
      'page-script-not-read user interface API': 2,
      'managed-package component': 1,
      'element-not-read analysis:CODE_HIDDEN': 1,
    });
    const card = made.facts.apex.screens.get(key('AuraDefinitionBundle:waivercard'));
    expect(card?.direct.map(({ how, object, place }) => [how, object, place.line])).toEqual([['ui-api', null, 3]]);
    const form = made.facts.apex.screens.get(key('LightningComponentBundle:disputeform'));
    expect(form?.direct.map(({ how, object }) => [how, object])).toEqual([['record-form', 'CustomObject:dispute__c']]);
    expect(counted(made.facts, /^ApexClass:waiverpanelcontroller/)).toEqual({
      'element-not-read Apex.flow of no written name': 1,
    });
  });
});
