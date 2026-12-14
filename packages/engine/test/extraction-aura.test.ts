/**
 * What an Aura component refers to (decision record 0095): what its markup names and what the strings of its
 * JavaScript name. The readers of the two languages are held by `extraction-javascript.test.ts` and
 * `extraction-markup.test.ts`.
 *
 * The first part runs on the fixture project and is measured with its answer key. The second runs on small components
 * that are written here, for what the fixture does not have.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { ApexSource, codes, key, viaOf, xml } from './helpers/written-source.ts';

const isAura = (key: string): boolean => key.startsWith('AuraDefinitionBundle:');

const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  return `${reference.from} ${file}:${String(line)}:${String(column)}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

/** The references of the components of a source as `file:line:column kind target [name] tier resolution via`. */
const said = (analysis: SourceAnalysis, from = 'AuraDefinitionBundle:'): string[] =>
  analysis.components
    .filter((one) => one.key.startsWith(from))
    .flatMap((one) => one.references)
    .map((one) => {
      const { file = '', line = 0, column = 0 } = one.location ?? {};
      const name = file.slice(file.lastIndexOf('/') + 1);
      return `${name}:${String(line)}:${String(column)} ${one.kind} ${String(one.to)} [${one.toNameRaw}] ${one.confidence} ${one.resolution} ${viaOf(one)}`;
    });

/** The issues of an analysis as `CODE file:line:column message`, the message without its place. */
const warned = (analysis: SourceAnalysis): string[] =>
  analysis.issues.map((one) => {
    const { path = '', line, column } = (one.details ?? {}) as { path?: string; line?: number; column?: number };
    const message = one.message.slice(one.message.indexOf(': ') + 2);
    return `${one.code} ${path.slice(path.lastIndexOf('/') + 1)}:${String(line)}:${String(column)} ${message}`;
  });

/** Holds every reference of the Aura components of a source against its file: at its place stands its name. */
function expectNamesAtTheirPlaces(source: ApexSource, analysis: SourceAnalysis): void {
  for (const component of analysis.components.filter((one) => isAura(one.key))) {
    for (const reference of component.references) {
      const { file = '', line = 0, column = 0 } = reference.location ?? {};
      const lines = new TextDecoder().decode(source.tree.read(file)).split('\n');
      const at = lines[line - 1]?.slice(column - 1, column - 1 + reference.toNameRaw.length);
      expect(at, `${file}:${String(line)}:${String(column)}`).toBe(reference.toNameRaw);
    }
  }
}

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

describe('the Aura component of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.file.includes('/aura/'));
  let analysis: SourceAnalysis;
  let references: readonly Reference[];

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, { apex: reader });
    references = analysis.components.filter((one) => isAura(one.key)).flatMap((one) => one.references);
  });

  it('gives every reference of the key of its markup and its JavaScript, at its place and tier, and no other', () => {
    expect(keyed).toHaveLength(11);
    expect(keyed.filter((one) => one.stretch)).toEqual([]);
    const wanted = keyed.map((one) =>
      `${one.from} ${one.id} ${one.via} ${one.tier}`.replace(` ${one.id} `, ` ${one.id.replace(/ /g, '')} `),
    );
    expect(references.map(idOf).sort()).toEqual(wanted.sort());
    // The JavaScript is read by one reader and the markup by the other.
    for (const reference of references) {
      expect(reference.origin).toBe(reference.location?.file.endsWith('.js') ? 'parser:javascript' : 'parser:markup');
    }
  });

  it('reports none of them where the key forbids a reference, and warns about nothing', () => {
    const forbidden = answers.negatives.filter((one) => one.file.includes('/aura/'));
    expect(forbidden).toHaveLength(3);
    for (const negative of forbidden) {
      const hit = references.filter(
        (one) => one.location?.file === negative.file && one.location.line === negative.line && one.to === negative.not,
      );
      expect(hit.map(idOf), `${negative.file}:${String(negative.line)}`).toEqual([]);
    }
    expect(analysis.issues.filter((one) => one.componentKey !== null && isAura(one.componentKey))).toEqual([]);
  });

  it('counts the component for each reader, and has the type among those an answer counts as read in part', () => {
    // Two Lightning web components and the two Aura components, and with their markup that of two Visualforce pages and
    // a Visualforce component.
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 4, failedFiles: 0 },
      { origin: 'parser:markup', components: 7, failedFiles: 0 },
    ]);
    expect(analysis.types).not.toContain('AuraDefinitionBundle');
    expect(analysis.readInPart).toContain('AuraDefinitionBundle');
    // A component that was read has an empty set of attributes (decision record 0100).
    expect(analysis.components.find((one) => one.key === key('AuraDefinitionBundle', 'invoicePanel'))?.attrs).toEqual(
      {},
    );
  });
});

/** A source with an object, three fields, a lookup to `Account`, a label and two classes of methods. */
function project(): ApexSource {
  const source = new ApexSource();
  source.object('Invoice__c', '<label>Invoice</label>');
  source.field('Invoice__c', 'Amount__c', '<type>Currency</type>');
  source.field('Invoice__c', 'Status__c', '<type>Text</type>');
  source.field(
    'Invoice__c',
    'Account__c',
    '<referenceTo>Account</referenceTo>',
    '<relationshipName>Invoices</relationshipName>',
    '<type>Lookup</type>',
  );
  source.field('Account', 'Tier__c', '<type>Text</type>');
  const labels = source.file(
    'labels/CustomLabels.labels-meta.xml',
    xml(
      'CustomLabels',
      '<labels>',
      '    <fullName>Greeting</fullName>',
      '    <language>en_US</language>',
      '    <protected>false</protected>',
      '    <shortDescription>Greeting</shortDescription>',
      '    <value>Hello</value>',
      '</labels>',
    ),
  );
  source.listed.push({ type: 'CustomLabels', fullName: 'CustomLabels', files: [labels] });
  source.listed.push({ type: 'CustomLabel', fullName: 'Greeting', files: [labels] });
  source.apexClass(
    'Ctrl',
    [
      'public with sharing class Ctrl {',
      '    @AuraEnabled',
      '    public static String one(Id recordId) { return null; }',
      '    public static String two(Id recordId) { return null; }',
      '    @AuraEnabled',
      '    public static String two(String name) { return null; }',
      '    @AuraEnabled',
      '    public static String three(Id recordId) { return null; }',
      '    @AuraEnabled',
      '    public static String three(String name) { return null; }',
      '    public static String four(Id recordId) { return null; }',
      '    @AuraEnabled',
      '    public static String shared() { return null; }',
      '    public class Inner {',
      '        @AuraEnabled',
      '        public String five() { return null; }',
      '    }',
      '}',
      '',
    ].join('\n'),
  );
  source.apexClass(
    'Base',
    [
      'public with sharing class Base {',
      '    @AuraEnabled',
      '    public static String load() { return null; }',
      '    @AuraEnabled',
      '    public static String shared() { return null; }',
      '    public static String hidden() { return null; }',
      '}',
      '',
    ].join('\n'),
  );
  return source;
}

describe('the analysis of an Aura component', () => {
  it('refers to its controller, and calls the @AuraEnabled methods that the strings of its JavaScript name', () => {
    const source = project();
    source.aura('panel', {
      'panel.cmp': '<aura:component controller="Ctrl">\n</aura:component>\n',
      'panelController.js': [
        '({',
        '    init: function (component, event, helper) {',
        "        var one = component.get('c.one');",
        '        var two = cmp.get("c.two");',
        "        helper.call(component, 'c.three');",
        "        var name = 'c.one';",
        "        var four = component.get('c.four');",
        "        var none = component.get('c.none');",
        "        var five = component.get('c.five');",
        "        var handler = component.getReference('c.one');",
        "        var built = component.get('c.one' + suffix);",
        "        var value = component.get('v.one');",
        "        var other = component.get('C.one');",
        "        var escaped = component.get('c.\\one');",
        '        var template = component.get(`c.one`);',
        "        var load = component.get('c.load');",
        '    }',
        '})',
        '',
      ].join('\n'),
      'panelHelper.js': "({ call: function (component, name) { return component.get('c.ONE'); } })\n",
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.cmp:1:29 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'panelController.js:3:36 calls ApexClass:ctrl#method:one(id) [one] probable resolved text',
      // Of two methods of a name, only the one that is @AuraEnabled.
      'panelController.js:4:30 calls ApexClass:ctrl#method:two(string) [two] probable resolved text',
      // Each of two that are, and a string that is the argument of no `get`.
      'panelController.js:5:35 calls ApexClass:ctrl#method:three(id) [three] probable resolved text',
      'panelController.js:5:35 calls ApexClass:ctrl#method:three(string) [three] probable resolved text',
      'panelController.js:6:23 calls ApexClass:ctrl#method:one(id) [one] probable resolved text',
      // A name is compared in any case, as Apex compares it.
      'panelHelper.js:1:63 calls ApexClass:ctrl#method:one(id) [ONE] probable resolved text',
    ]);
    // A method that is not @AuraEnabled, a name the class does not have, a method of an inner class, the action that
    // `getReference` takes, a string that is joined, an attribute, a string with an escape, a template and a method of
    // a class that is not its controller give nothing, and no warning.
    expect(analysis.issues).toEqual([]);
    // Without the reader of Apex, no method is known, and only the controller is referred to.
    expect(said(analyseSource(source.tree, source.listed))).toEqual([
      'panel.cmp:1:29 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
    ]);
  });

  it('calls the methods of the controllers of the components it extends too, the nearest first', () => {
    const source = project();
    source.aura('base', { 'base.cmp': '<aura:component controller="Base" extensible="true" abstract="true"/>\n' });
    source.aura('middle', { 'middle.cmp': '<aura:component extends="c:base" extensible="true"/>\n' });
    const calls =
      "({ run: function (c) { c.get('c.load'); c.get('c.shared'); c.get('c.one'); c.get('c.hidden'); } })\n";
    source.aura('own', {
      'own.cmp': '<aura:component extends="c:Middle" implements="c:alone" controller="Ctrl"/>\n',
      'ownController.js': calls,
    });
    source.aura('heir', { 'heir.cmp': '<aura:component extends="c:middle"/>\n', 'heirHelper.js': calls });
    source.aura('alone', { 'alone.cmp': '<aura:component/>\n', 'aloneHelper.js': calls });
    source.aura('lost', { 'lost.cmp': '<aura:component extends="c:missing"/>\n', 'lostHelper.js': calls });
    // A component of Salesforce it extends is not the component of the project of that name.
    source.aura('salesforce', {
      'salesforce.cmp': '<aura:component extends="force:base"/>\n',
      'salesforceHelper.js': calls,
    });
    source.aura('loopA', { 'loopA.cmp': '<aura:component extends="c:loopB"/>\n', 'loopAHelper.js': calls });
    source.aura('loopB', { 'loopB.cmp': '<aura:component extends="c:loopA"/>\n' });
    source.aura('remote', {
      'remote.cmp': '<aura:component controller="ns.Remote" extends="c:base"/>\n',
      'remoteHelper.js': calls,
    });
    source.aura('gone', {
      'gone.cmp': '<aura:component controller=" Missing "/>\n',
      'goneHelper.js': calls,
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    const calling = (name: string): string[] =>
      said(analysis, key('AuraDefinitionBundle', name)).filter((one) => one.includes(' calls '));
    // Its own controller first, then that of the component it extends, through one that has none.
    expect(calling('own')).toEqual([
      'ownController.js:1:33 calls ApexClass:base#method:load() [load] probable resolved text',
      'ownController.js:1:50 calls ApexClass:ctrl#method:shared() [shared] probable resolved text',
      'ownController.js:1:69 calls ApexClass:ctrl#method:one(id) [one] probable resolved text',
    ]);
    expect(calling('heir')).toEqual([
      'heirHelper.js:1:33 calls ApexClass:base#method:load() [load] probable resolved text',
      'heirHelper.js:1:50 calls ApexClass:base#method:shared() [shared] probable resolved text',
    ]);
    // No controller, a component that is not there, and components that extend each other.
    expect(calling('alone')).toEqual([]);
    expect(calling('lost')).toEqual([]);
    expect(calling('salesforce')).toEqual([]);
    expect(calling('loopA')).toEqual([]);
    // A class of a package and a class the snapshot lacks have no methods that are known: the next controller has.
    expect(said(analysis, key('AuraDefinitionBundle', 'remote'))).toEqual([
      'remote.cmp:1:32 references ApexClass:ns__remote [Remote] confirmed external attribute',
      'remote.cmp:1:51 references AuraDefinitionBundle:base [base] confirmed resolved attribute',
      'remoteHelper.js:1:33 calls ApexClass:base#method:load() [load] probable resolved text',
      'remoteHelper.js:1:50 calls ApexClass:base#method:shared() [shared] probable resolved text',
    ]);
    expect(said(analysis, key('AuraDefinitionBundle', 'gone'))).toEqual([
      'gone.cmp:1:30 references null [Missing] confirmed unresolved attribute',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('refers to the labels of its expressions and of the strings of its JavaScript', () => {
    const source = project();
    source.aura('panel', {
      'panel.cmp': [
        '<aura:component>',
        '    <lightning:card title="{!$Label.c.Greeting}" footer="{#$Label.ns.Hello}">',
        "        <p>{!format($Label.c.Greeting, v.name) + ' ' + $Label.c.Missing}</p>",
        '        {! v.first ? \'$Label.c.InAString\' : "{$Label.c.Quoted}" }',
        '        <!-- {!$Label.c.InAComment} -->',
        '        $Label.c.OutsideAnExpression {v.$Label.c.NoExpression}',
        '        <p title="{!$Label.c}">{!$Label.c[v.name]} {!my$Label.c.NotOne} {!v.$Label.c.Greeting}</p>',
        '        <p title="{!$Label.c.NotClosed">{!$Label.c.Greeting</p>',
        '        <p title="{!$Label.C.Greeting}">{!$Label.c.Greeting.length} {!$Label.c.Greeting[0]}</p>',
        "        <p>{! 'a\\' $Label.c.InAString ' + $Label.c.Greeting} {! \"it's $Label.c.Quoted\" + $Label.ns.Hello}</p>",
        '        <p title="{!v.kind == &quot;$Label.c.InAString&quot; ? $Label.c.Greeting : &apos;}&apos;}">x</p>',
        '        <p title="{!v.kind == &apos;$Label.c.InAString&apos; ? &#39;$Label.c.InAString&#39; : &#34;$Label.c.Quoted&#34;}">{!$Label.ns.Hello}</p>',
        '    </lightning:card>',
        '</aura:component>',
        '',
      ].join('\n'),
      'panelHelper.js': [
        '({',
        '    labels: function () {',
        "        var one = $A.get('$Label.c.Greeting');",
        '        var two = $A.get("$Label.ns.Hello");',
        "        var listed = ['$Label.c.Missing'];",
        "        var all = $A.get('$Label');",
        "        var built = $A.get('$Label.c.' + name);",
        "        var joined = $A.get('$Label.c.Greeting' + suffix);",
        "        var escaped = $A.get('$Label.c.\\x47reeting');",
        "        var deeper = $A.get('$Label.c.Greeting.length');",
        "        var longer = $A.get('$Label.c.Greeting!');",
        "        var compared = longer.indexOf('$Label') === 0;",
        "        var other = $A.get('$Labels.c.Greeting') + $A.get('$Locale.language') + 'the $Label.c.Greeting';",
        '    }',
        '})',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.cmp:2:39 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      'panel.cmp:2:70 references CustomLabel:ns__hello [Hello] confirmed external merge-field',
      'panel.cmp:3:30 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      'panel.cmp:3:65 references null [Missing] confirmed unresolved merge-field',
      // `v.$Label.c.Greeting` is read as the label: nothing else of an expression is read.
      'panel.cmp:7:86 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      // The namespace `c` is read in any case.
      'panel.cmp:9:30 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      // A string of an expression ends at its own quote, and a backslash keeps the quote after it in the string.
      'panel.cmp:10:52 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      'panel.cmp:10:100 references CustomLabel:ns__hello [Hello] confirmed external merge-field',
      // The markup is XML, and can write the quotes of a string as entities.
      'panel.cmp:11:73 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      'panel.cmp:12:135 references CustomLabel:ns__hello [Hello] confirmed external merge-field',
      'panelHelper.js:3:36 references CustomLabel:greeting [Greeting] probable resolved text',
      'panelHelper.js:4:37 references CustomLabel:ns__hello [Hello] probable external text',
      'panelHelper.js:5:33 references null [Missing] probable unresolved text',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panel.cmp:7:21 the expression "$Label.c" names no label in a form that is known here.',
      'NAME_NOT_READ panel.cmp:7:34 the expression "$Label.c[v.name]" names no label in a form that is known here.',
      // More after the name of a label is no form that is known, and the label is not taken from it.
      'NAME_NOT_READ panel.cmp:9:43 the expression "$Label.c.Greeting.length" names no label in a form that is known here.',
      'NAME_NOT_READ panel.cmp:9:71 the expression "$Label.c.Greeting[0]" names no label in a form that is known here.',
      'NAME_NOT_READ panelHelper.js:6:27 the string "$Label" names the labels while the code runs, so which label it names is not known.',
      'NAME_NOT_READ panelHelper.js:7:29 the string "$Label.c." names the labels while the code runs, so which label it names is not known.',
      'NAME_NOT_READ panelHelper.js:8:30 the string "$Label.c.Greeting" names the labels while the code runs, so which label it names is not known.',
      'NAME_NOT_READ panelHelper.js:9:31 the string "$Label.c.\\x47reeting" is written with an escape, and is not read.',
      'NAME_NOT_READ panelHelper.js:10:30 the string "$Label.c.Greeting.length" names the labels while the code runs, so which label it names is not known.',
      'NAME_NOT_READ panelHelper.js:11:30 the string "$Label.c.Greeting!" names the labels while the code runs, so which label it names is not known.',
    ]);
  });

  it('refers to the static resources of its expressions and of the strings of its JavaScript (decision record 0195)', () => {
    const source = project();
    const lantern = source.file(
      'staticresources/Lantern.resource-meta.xml',
      xml('StaticResource', '<cacheControl>Private</cacheControl>', '<contentType>text/css</contentType>'),
    );
    source.listed.push({ type: 'StaticResource', fullName: 'Lantern', files: [lantern] });
    source.aura('panel', {
      'panel.cmp': [
        '<aura:component>',
        '    <ltng:require styles="{!$Resource.Lantern}" scripts="{!$Resource.Wick + \'/js/wick.js\'}"/>',
        '    <img src="{!$Resource.ns__Taper}"/>',
        '    <p title="{!$Resource}">{!$Resource.Lantern.css} {!$Resource[v.name]} {!my$Resource.Wick}</p>',
        "    <p>{! 'the $Resource.Glimmer'} $Resource.Glimmer</p>",
        '    <p>{#$Resource.Glimmer}</p>',
        '</aura:component>',
        '',
      ].join('\n'),
      'panelHelper.js': [
        '({',
        '    resources: function () {',
        "        var one = $A.get('$Resource.Lantern');",
        "        var built = $A.get('$Resource.' + name);",
        "        var path = $A.get('$Resource.Wick') + '/js/wick.js';",
        "        var deeper = $A.get('$Resource.Wick.js');",
        "        var escaped = $A.get('$Resource.\\x57ick');",
        "        var every = $A.get('$Resource');",
        "        var same = name === '$Resource';",
        '    }',
        '})',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.cmp:2:39 references StaticResource:lantern [Lantern] confirmed resolved merge-field',
      // A path after the name is no part of it.
      'panel.cmp:2:70 references null [Wick] confirmed unresolved merge-field',
      // A resource of a package holds the prefix of its package.
      'panel.cmp:3:27 references StaticResource:ns__taper [ns__Taper] confirmed external merge-field',
      'panel.cmp:6:20 references null [Glimmer] confirmed unresolved merge-field',
      'panelHelper.js:3:37 references StaticResource:lantern [Lantern] probable resolved text',
      'panelHelper.js:5:38 references null [Wick] probable unresolved text',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panel.cmp:4:17 the expression "$Resource" names no static resource in a form that is known here.',
      'NAME_NOT_READ panel.cmp:4:31 the expression "$Resource.Lantern.css" names no static resource in a form that is known here.',
      'NAME_NOT_READ panel.cmp:4:56 the expression "$Resource[v.name]" names no static resource in a form that is known here.',
      'NAME_NOT_READ panelHelper.js:4:29 the string "$Resource." names a static resource while the code runs, so which one it names is not known.',
      'NAME_NOT_READ panelHelper.js:6:30 the string "$Resource.Wick.js" names a static resource while the code runs, so which one it names is not known.',
      'NAME_NOT_READ panelHelper.js:7:31 the string "$Resource.\\x57ick" is written with an escape, and is not read.',
      // `$Resource` alone, where `get` takes it, is a static resource whose name the code builds. In a comparison it
      // names nothing.
      'NAME_NOT_READ panelHelper.js:8:29 the string "$Resource" names a static resource while the code runs, so which one it names is not known.',
    ]);
  });

  it('refers to a label that a comment of its JavaScript names (decision record 0195)', () => {
    const source = project();
    source.aura('panel', {
      'panelHelper.js': [
        '({',
        '    nudge: function (helper) {',
        "        // helper.show($A.get('$Label.c.Chime'));",
        '        /* $Label.ns.Nudge, $Label.c, my$Label.c.Chime',
        "           and $Label.c.Chime.length */ var one = 'c.load';",
        '        // Shows $Label.c.Glow. Then $Label.c.Spark.name, $Label.c.Spark.',
        "        var url = '// $Label.c.Tinder'; var pattern = /\\/\\/ $Label.c.Tinder/;",
        '    }',
        '})',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panelHelper.js:3:41 references null [Chime] probable unresolved comment',
      'panelHelper.js:4:22 references CustomLabel:ns__nudge [Nudge] probable external comment',
      // A point that ends a sentence is no part of the name, but one that a name follows is.
      'panelHelper.js:6:27 references null [Glow] probable unresolved comment',
      'panelHelper.js:6:68 references null [Spark] probable unresolved comment',
    ]);
    // A comment holds no form that is not known: nothing in it is a warning.
    expect(analysis.issues).toEqual([]);
  });

  it('refers to the class of a data source and to the objects of its design (decision record 0195)', () => {
    const source = project();
    source.apexClass('Keeper', ['public with sharing class Keeper {', '}', ''].join('\n'));
    source.aura('panel', {
      'panel.cmp': '<aura:component implements="flexipage:availableForRecordHome"/>\n',
      'panel.design': [
        '<design:component label="Panel">',
        '    <design:attribute name="one" datasource="apex://Keeper"/>',
        '    <design:attribute name="two" datasource=" apex://ns.Pewter "/>',
        '    <design:attribute name="three" datasource="Lamp,Wick"/>',
        '    <design:attribute name="four" datasource="apex://Bramble"/>',
        '    <design:attribute name="five" datasource="APEX://Keeper"/>',
        '    <design:attribute name="six" datasource="apex://"/>',
        '    <design:layout datasource="apex://Lamp"/>',
        '    <sfdc:objects>',
        '        <sfdc:object>Invoice__c</sfdc:object>',
        '        <sfdc:object> Account </sfdc:object>',
        '        <sfdc:object>Not one</sfdc:object>',
        '        <sfdc:object/>',
        '        <sfdc:object><!-- the first -->Hinged__c<!-- of them --></sfdc:object>',
        '        <sfdc:object><![CDATA[Wick__c]]></sfdc:object>',
        '        <sfdc:object>Taper__c<b/></sfdc:object>',
        '        <sfdc:object>Glimmer__c',
        '    </sfdc:objects>',
        '</design:component>',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.design:2:53 references ApexClass:keeper [Keeper] confirmed resolved datasource',
      'panel.design:5:54 references null [Bramble] confirmed unresolved datasource',
      // `apex://` is read in any case, as in the file of metadata of a Lightning web component.
      'panel.design:6:54 references ApexClass:keeper [Keeper] confirmed resolved datasource',
      'panel.design:10:22 references CustomObject:invoice__c [Invoice__c] confirmed resolved target',
      'panel.design:11:23 references CustomObject:account [Account] confirmed external target',
      // A comment beside the name is no part of it.
      'panel.design:14:40 references null [Hinged__c] confirmed unresolved target',
    ]);
    // An element without its end tag gives nothing, and `datasource` of another element than an attribute neither.
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panel.design:3:54 the data source "apex://ns.Pewter" names no Apex class in a form that is known here.',
      'NAME_NOT_READ panel.design:7:53 the data source "apex://" names no Apex class in a form that is known here.',
      'NAME_NOT_READ panel.design:12:22 the object "Not one" of the design is not built like a name, and is not read.',
      'NAME_NOT_READ panel.design:15:22 the object "<![CDATA[Wick__c]]>" of the design is not written as one text between its tags, and is not read.',
      'NAME_NOT_READ panel.design:16:22 the object "Taper__c<b/>" of the design is not written as one text between its tags, and is not read.',
    ]);
  });

  it('reads a data source and the objects only of the file of its design (decision record 0195)', () => {
    const source = project();
    source.aura('panel', {
      'panel.cmp': [
        '<aura:component>',
        '    <design:attribute name="one" datasource="apex://Keeper"/>',
        '    <sfdc:objects><sfdc:object>Invoice__c</sfdc:object></sfdc:objects>',
        '</aura:component>',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
  });

  it('refers to the components and the events that the strings of its JavaScript name', () => {
    const source = project();
    source.aura('other', { 'other.cmp': '<aura:component/>\n' });
    source.aura('saved', { 'saved.evt': '<aura:event type="APPLICATION"/>\n' });
    source.bundle('web', { 'web.js': 'export default 1;\n' });
    source.aura('panel', {
      'panel.cmp': '<aura:component/>\n',
      'panelHelper.js': [
        '({',
        '    open: function (component) {',
        "        $A.createComponent('c:other', {}, function () {});",
        '        $A.createComponents([["c:web", {}], ["c:missing", {}], ["lightning:button", {}]]);',
        "        $A.get('e.c:saved').fire();",
        "        $A.get('e.c:web').fire();",
        "        $A.get('e.force:refreshView').fire();",
        "        $A.createComponent('c:' + name, {});",
        "        $A.createComponent('c:other' + suffix, {});",
        "        $A.createComponent('c:\\other', {});",
        "        $A.get('e.c:9');",
        "        var more = ['c:not c:other', 'c:other and more'];",
        '        $A.createComponent(`c:other`, {});',
        "        var style = 'ns:other' + 'markup://c:other';",
        '    }',
        '})',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis, key('AuraDefinitionBundle', 'panel'))).toEqual([
      'panelHelper.js:3:31 references AuraDefinitionBundle:other [other] probable resolved text',
      // A component the code makes is a Lightning web component where no Aura component has the name.
      'panelHelper.js:4:34 references LightningComponentBundle:web [web] probable resolved text',
      'panelHelper.js:4:49 references null [missing] probable unresolved text',
      'panelHelper.js:5:21 references AuraDefinitionBundle:saved [saved] probable resolved text',
      // An event is of Aura, never a Lightning web component.
      'panelHelper.js:6:21 references null [web] probable unresolved text',
    ]);
    // A component and an event of Salesforce, a template and a string that only ends like a component give nothing.
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panelHelper.js:8:29 the string "c:" names a component while the code runs, so which component it names is not known.',
      'NAME_NOT_READ panelHelper.js:9:29 the string "c:other" names a component while the code runs, so which component it names is not known.',
      'NAME_NOT_READ panelHelper.js:10:29 the string "c:\\other" is written with an escape, and is not read.',
      'NAME_NOT_READ panelHelper.js:11:17 the string "e.c:9" names no component in a form that is known here.',
      'NAME_NOT_READ panelHelper.js:12:22 the string "c:not c:other" names no component in a form that is known here.',
      'NAME_NOT_READ panelHelper.js:12:39 the string "c:other and more" names no component in a form that is known here.',
    ]);
  });

  it('refers to the components its markup holds, extends, implements, handles, registers and needs', () => {
    const source = project();
    source.aura('other', { 'other.cmp': '<aura:component/>\n' });
    source.aura('both', { 'both.cmp': '<aura:component/>\n' });
    source.aura('saved', { 'saved.evt': '<aura:event type="COMPONENT" extends="c:other"/>\n' });
    source.aura('provider', { 'provider.intf': '<aura:interface extends="c:other, c:missing"/>\n' });
    source.bundle('web', { 'web.js': 'export default 1;\n' });
    source.bundle('both', { 'both.js': 'export default 1;\n' });
    const folder = source.aura('panel', {
      'panel.cmp': [
        '<aura:component extends="c:other" implements="force:hasRecordId, c:provider,flexipage:availableForAllPageTypes , c:web">',
        '    <aura:handler name="init" value="{!this}" action="{!c.init}"/>',
        '    <aura:handler event="c:saved" action="{!c.saved}"/>',
        '    <aura:handler event="force:refreshView" action="{!c.init}"/>',
        '    <aura:registerEvent name="saved" type="c:saved"/>',
        '    <aura:registerEvent name="web" type="c:web"/>',
        '    <aura:dependency resource="markup://c:web"/>',
        '    <aura:dependency resource="c:other" type="COMPONENT"/>',
        '    <aura:dependency resource="markup://c:*"/>',
        '    <aura:dependency resource="markup://force:navigateToSObject" type="EVENT"/>',
        '    <aura:dependency resource="{!v.resource}"/>',
        '    <aura:if isTrue="{!v.shown}">',
        '        <c:other aura:id="one"><C:Web/><c:both/><c:missing/></c:other>',
        '        <ui:button label="Old"/><lightning:button label="New"/><ltng:require styles="x"/><auraStorage:init/>',
        '        <ns:thing/><c:odd-one/><div class="c:other"><svg:path/></div>',
        '    </aura:if>',
        '    <aura:set attribute="extends" value="c:other"/>',
        '    <aura:handler event="saved"/>',
        '    <aura:handler event="ns:changed"/>',
        '    <aura:handler event=" c:9 "/>',
        '    <aura:handler event="C:Saved"/>',
        '    <aura:handler event=" {!v.event}"/>',
        '    <aura:dependency resource="MARKUP://c:other"/>',
        '</aura:component>',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis, key('AuraDefinitionBundle', 'panel'))).toEqual([
      'panel.cmp:1:28 references AuraDefinitionBundle:other [other] confirmed resolved attribute',
      'panel.cmp:1:68 references AuraDefinitionBundle:provider [provider] confirmed resolved attribute',
      // What a component implements is an interface of Aura, never a Lightning web component.
      'panel.cmp:1:116 references null [web] confirmed unresolved attribute',
      'panel.cmp:3:28 references AuraDefinitionBundle:saved [saved] confirmed resolved attribute',
      'panel.cmp:5:46 references AuraDefinitionBundle:saved [saved] confirmed resolved attribute',
      'panel.cmp:6:44 references null [web] confirmed unresolved attribute',
      // What a component needs can be a Lightning web component.
      'panel.cmp:7:43 references LightningComponentBundle:web [web] confirmed resolved attribute',
      'panel.cmp:8:34 references AuraDefinitionBundle:other [other] confirmed resolved attribute',
      'panel.cmp:13:12 references AuraDefinitionBundle:other [other] confirmed resolved tag',
      // A tag names a Lightning web component where no Aura component has the name.
      'panel.cmp:13:35 references LightningComponentBundle:web [Web] confirmed resolved tag',
      'panel.cmp:13:43 references AuraDefinitionBundle:both [both] confirmed resolved tag',
      'panel.cmp:13:52 references null [missing] confirmed unresolved tag',
      // The namespace `c` is read in any case.
      'panel.cmp:21:28 references AuraDefinitionBundle:saved [Saved] confirmed resolved attribute',
    ]);
    expect(said(analysis, key('AuraDefinitionBundle', 'saved'))).toEqual([
      'saved.evt:1:41 references AuraDefinitionBundle:other [other] confirmed resolved attribute',
    ]);
    expect(said(analysis, key('AuraDefinitionBundle', 'provider'))).toEqual([
      'provider.intf:1:28 references AuraDefinitionBundle:other [other] confirmed resolved attribute',
      'provider.intf:1:37 references null [missing] confirmed unresolved attribute',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panel.cmp:9:43 "c:*" names no component in a form that is known here.',
      'NAME_NOT_READ panel.cmp:15:10 the tag "ns:thing" is of a namespace that is not known here, so the component it names is not known.',
      'NAME_NOT_READ panel.cmp:15:23 the tag "c:odd-one" names no component in a form that is known here.',
      'NAME_NOT_READ panel.cmp:15:54 the tag "svg:path" is of a namespace that is not known here, so the component it names is not known.',
      'NAME_NOT_READ panel.cmp:18:26 "saved" names no component in a form that is known here.',
      'NAME_NOT_READ panel.cmp:19:26 "ns:changed" is of a namespace that is not known here, so the component it names is not known.',
      'NAME_NOT_READ panel.cmp:20:29 "c:9" names no component in a form that is known here.',
      // `markup://` is written in lower case. A value in braces after a space names nothing.
      'NAME_NOT_READ panel.cmp:23:32 "MARKUP://c:other" is of a namespace that is not known here, so the component it names is not known.',
    ]);
    expect(analysis.issues.every((one) => one.details?.['path'] === `${folder}/panel.cmp`)).toBe(true);
  });

  it('refers to the objects of its attributes and to the fields that force:recordData loads', () => {
    const source = project();
    const folder = source.aura('panel', {
      'panel.cmp': [
        '<aura:component>',
        '    <force:recordData fields="Amount__c, Account__r.Tier__c" targetFields="{!v.early}"/>',
        '    <aura:attribute name="invoice" type="Invoice__c"/>',
        '    <aura:attribute name="invoices" type=" Invoice__c[] "/>',
        '    <aura:attribute name="listed" type="List&lt;Invoice__c&gt;"/>',
        '    <aura:attribute name="list" type="List<Account>"/>',
        '    <aura:attribute name="set" type="set< Remote__c >"/>',
        '    <aura:attribute name="early" type="Invoice__c[]"/>',
        '    <aura:attribute name="simple" type="Object"/>',
        '    <aura:attribute name="name" type="String"/>',
        '    <aura:attribute name="body" type="Aura.Component[]"/>',
        '    <aura:attribute name="wrapped" type="Ctrl"/>',
        '    <aura:attribute name="mapped" type="Map<String, Invoice__c>"/>',
        '    <aura:attribute name="shown" type="{!v.type}"/>',
        '    <aura:attribute type="Account" name="Account"/>',
        '    <lightning:input type="Invoice__c"/>',
        '    <force:recordData recordId="{!v.recordId}" fields="Status__c,Missing__c" targetRecord="{! v.Invoice }"/>',
        '    <force:recordData fields="Name" targetFields="{!v.simple}"/>',
        '    <force:recordData fields="Status__c"/>',
        '    <force:recordData fields="Status__c" targetFields="{!v.unknown}"/>',
        '    <force:recordData fields="Status__c" targetFields="{!v.invoice.Account__r}"/>',
        '    <force:recordData fields="{!v.fields}" targetFields="{!v.invoice}"/>',
        '    <force:recordData fields="Status__c, ,Not a field,Id" targetFields="{!v.invoice}"/>',
        '    <force:recordData layoutType="FULL" targetFields="{!v.invoice}"/>',
        '    <force:recordData fields="Tier__c" targetFields="{#v.account}" targetRecord="{!v.invoice}"/>',
        '    <Aura:Attribute name="upper" type="List<Invoice__c>"/>',
        '    <force:recordData fields="Amount__c" targetFields="{!v.Upper}"/>',
        '    <aura:attribute name="inner" type="Invoice__c.Row"/>',
        '    <Aura:Method name="refresh"><aura:attribute name="invoice" type="Account"/></Aura:Method>',
        '</aura:component>',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.cmp:3:42 references CustomObject:invoice__c [Invoice__c] confirmed resolved attribute',
      'panel.cmp:4:44 references CustomObject:invoice__c [Invoice__c] confirmed resolved attribute',
      // The markup is XML, and writes the brackets of a list as entities.
      'panel.cmp:5:49 references CustomObject:invoice__c [Invoice__c] confirmed resolved attribute',
      'panel.cmp:6:44 references CustomObject:account [Account] confirmed external attribute',
      // An object that the snapshot lacks is one by its name.
      'panel.cmp:7:43 references null [Remote__c] confirmed unresolved attribute',
      'panel.cmp:8:40 references CustomObject:invoice__c [Invoice__c] confirmed resolved attribute',
      'panel.cmp:15:27 references CustomObject:account [Account] confirmed external attribute',
      'panel.cmp:26:45 references CustomObject:invoice__c [Invoice__c] confirmed resolved attribute',
      // The parameter of a method is of an object too, and is no attribute that `v.invoice` reads: line 23 stays.
      'panel.cmp:29:70 references CustomObject:account [Account] confirmed external attribute',
      // The attribute that the fields are loaded into is declared after them, and is of a list of the object.
      'panel.cmp:2:31 references CustomField:invoice__c.amount__c [Amount__c] probable resolved attribute',
      'panel.cmp:2:42 references CustomField:invoice__c.account__c [Account__r] probable resolved attribute',
      'panel.cmp:2:53 references CustomField:account.tier__c [Tier__c] probable resolved attribute',
      'panel.cmp:17:56 references CustomField:invoice__c.status__c [Status__c] probable resolved attribute',
      'panel.cmp:17:66 references null [Missing__c] probable unresolved attribute',
      'panel.cmp:23:31 references CustomField:invoice__c.status__c [Status__c] probable resolved attribute',
      // `targetFields` says which attribute is filled where both are there.
      'panel.cmp:25:31 references CustomField:account.tier__c [Tier__c] probable resolved attribute',
      // The tag and the name of an attribute are read in any case, and the attribute can be a list of the object.
      'panel.cmp:27:31 references CustomField:invoice__c.amount__c [Amount__c] probable resolved attribute',
    ]);
    // An attribute that is of no object, none, one the markup does not declare and a path into one say nothing of
    // the object. A field `Id` is no component, and a field in braces is not read.
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panel.cmp:23:43 the field "Not a field" is not built like the name of one.',
      'PATH_NOT_FOLLOWED panel.cmp:18:31 nothing says which object "Name" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED panel.cmp:19:31 nothing says which object "Status__c" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED panel.cmp:20:31 nothing says which object "Status__c" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED panel.cmp:21:31 nothing says which object "Status__c" is a field of, so it was not followed.',
    ]);
    expect(analysis.issues.every((one) => one.details?.['path'] === `${folder}/panel.cmp`)).toBe(true);
  });

  it('refers to the objects and fields that base components name, as in a template', () => {
    const source = project();
    source.aura('panel', {
      'panel.cmp': [
        '<aura:component>',
        '    <lightning:recordEditForm objectApiName="Invoice__c" recordId="{!v.recordId}">',
        '        <div><lightning:inputField fieldName="Amount__c"/></div>',
        '        <lightning:outputField fieldName="Account__r.Tier__c"/>',
        '        <lightning:inputField fieldName="{!v.field}"/>',
        '        <lightning:input fieldName="Status__c"/>',
        '    </lightning:recordEditForm>',
        '    <lightning:recordViewForm objectApiName="{!v.object}">',
        '        <lightning:outputField fieldName="Status__c"/>',
        '    </lightning:recordViewForm>',
        '    <lightning:inputField fieldName="Status__c"/>',
        '    <c:other objectApiName="Invoice__c"><lightning:inputField fieldName="Status__c"/></c:other>',
        '    <lightning:recordForm objectApiName="Not an object"/>',
        '</aura:component>',
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.cmp:2:46 references CustomObject:invoice__c [Invoice__c] probable resolved attribute',
      'panel.cmp:3:47 references CustomField:invoice__c.amount__c [Amount__c] probable resolved attribute',
      'panel.cmp:4:43 references CustomField:invoice__c.account__c [Account__r] probable resolved attribute',
      'panel.cmp:4:54 references CustomField:account.tier__c [Tier__c] probable resolved attribute',
      'panel.cmp:12:8 references null [other] confirmed unresolved tag',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ panel.cmp:13:42 the object "Not an object" is not built like the name of one.',
      'PATH_NOT_FOLLOWED panel.cmp:9:43 nothing says which object "Status__c" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED panel.cmp:11:38 nothing says which object "Status__c" is a field of, so it was not followed.',
      'PATH_NOT_FOLLOWED panel.cmp:12:74 nothing says which object "Status__c" is a field of, so it was not followed.',
    ]);
  });

  it('reads the markup of an application and of a design, and of the other files of the bundle only the tokens of a style sheet', () => {
    const source = project();
    source.aura('shell', {
      'shell.app':
        '<aura:application controller="Ctrl" extends="force:slds">\n    {!$Label.c.Greeting}\n</aura:application>\n',
      'shell.design':
        '<design:component label="{!$Label.c.Greeting}" controller="Base">\n    <sfdc:objects><sfdc:object>Invoice__c</sfdc:object></sfdc:objects>\n</design:component>\n',
      // A style sheet is read for the tokens it uses alone, and this one uses none (decision record 0199).
      'shell.css': '.THIS { content: "{!$Label.c.Greeting}"; }\n',
      'shell.svg': '<svg><c:other title="{!$Label.c.Greeting}"/></svg>\n',
      'shell.auradoc': '<aura:documentation><c:other/></aura:documentation>\n',
      'shell.tokens': '<aura:tokens extends="c:other"/>\n',
      'shell.html': '<p title="{!$Label.c.Greeting}"><c:other/></p>\n',
      'shellRenderer.js': "({ render: function (c) { return c.get('c.one') + c.get('c.load'); } })\n",
    });
    // A component is read wherever its folder lies, also below a folder of the name of the tests of a Lightning web
    // component.
    const deep = [
      source.file('__tests__/aura/deep/deep.cmp', '<aura:component controller="Base"/>\n'),
      source.file(
        '__tests__/aura/deep/deep.cmp-meta.xml',
        xml('AuraDefinitionBundle', '<apiVersion>65.0</apiVersion>'),
      ),
    ];
    source.listed.push({ type: 'AuraDefinitionBundle', fullName: 'deep', files: deep });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'deep.cmp:1:29 references ApexClass:base [Base] confirmed resolved attribute',
      'shell.app:1:31 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'shell.app:2:16 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      // The first element of a design names no controller: the methods of `Base` are not those of the component.
      'shell.design:1:37 references CustomLabel:greeting [Greeting] confirmed resolved merge-field',
      // The objects of a design (decision record 0195).
      'shell.design:2:32 references CustomObject:invoice__c [Invoice__c] confirmed resolved target',
      'shellRenderer.js:1:43 calls ApexClass:ctrl#method:one(id) [one] probable resolved text',
    ]);
    expect(analysis.issues).toEqual([]);
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 2, failedFiles: 0 },
    ]);
  });

  it('refers to the default tokens of its namespace where a style sheet uses a token (decision record 0199)', () => {
    const source = project();
    source.aura('defaultTokens', {
      'defaultTokens.tokens':
        '<aura:tokens extends="force:base">\n    <aura:token name="wickColor" value="#fff"/>\n</aura:tokens>\n',
    });
    // One reference, at the first use, in the long or the short form.
    source.aura('lamp', {
      'lamp.cmp': '<aura:component/>\n',
      'lamp.css': '.THIS {\n    background: token(wickColor);\n    color: t(wickColor);\n}\n',
    });
    source.aura('wick', { 'wick.cmp': '<aura:component/>\n', 'wick.css': '.THIS { color: t(wickColor); }\n' });
    // A token in a comment or in a string is none, and a style sheet without a token names nothing.
    source.aura('taper', {
      'taper.cmp': '<aura:component/>\n',
      'taper.css': '/* t(wickColor) */\n.THIS { content: "token(wickColor)"; }\n',
    });
    // A style sheet that is not closed keeps the use before, and warns.
    source.aura('glow', {
      'glow.cmp': '<aura:component/>\n',
      'glow.css': '.THIS { color: t(wickColor); }\n/* open\n',
    });
    // A component of a package names the bundle of its package, which the snapshot does not hold: it is external.
    source.aura('pkg__beacon', {
      'beacon.cmp': '<aura:component/>\n',
      'beacon.css': '.THIS { color: t(wickColor); }\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'glow.css:1:16 references AuraDefinitionBundle:defaulttokens [t] confirmed resolved style',
      'lamp.css:2:17 references AuraDefinitionBundle:defaulttokens [token] confirmed resolved style',
      'beacon.css:1:16 references AuraDefinitionBundle:pkg__defaulttokens [t] confirmed external style',
      'wick.css:1:16 references AuraDefinitionBundle:defaulttokens [t] confirmed resolved style',
    ]);
    expect(warned(analysis)).toEqual([
      'FILE_NOT_READ glow.css:2:1 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
    ]);
    // A style sheet is read for its tokens alone: it does not make a component read, and the reader of the JavaScript
    // counts the file it could not read to its end. The markup makes each component read.
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 0, failedFiles: 1 },
      { origin: 'parser:markup', components: 5, failedFiles: 0 },
    ]);
    expect(analysis.components.find((one) => one.key === key('AuraDefinitionBundle', 'defaultTokens'))).toMatchObject({
      attrs: null,
      references: [],
    });
    // Where the markup is hidden, only the tokens are known.
    const hidden = project();
    hidden.aura('defaultTokens', { 'defaultTokens.tokens': '<aura:tokens/>\n' });
    hidden.aura('shade', { 'shade.cmp': '(hidden)', 'shade.css': '.THIS { color: t(wickColor); }\n' });
    const shaded = analyseSource(hidden.tree, hidden.listed, { apex: reader });
    expect(said(shaded)).toEqual([
      'shade.css:1:16 references AuraDefinitionBundle:defaulttokens [t] confirmed resolved style',
    ]);
    expect(shaded.issues.map((one) => one.message)).toEqual([
      'aura/shade/shade.cmp holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Aura component is not analysed: only the tokens its style sheets use are read, so what it refers to is known only in part.',
    ]);
    expect(shaded.components.find((one) => one.key === key('AuraDefinitionBundle', 'shade'))?.attrs).toBeNull();
    // A style sheet is read as any file of a bundle is: one that is not UTF-8 is an error, and one that holds only
    // `(hidden)` is not read.
    const odd = project();
    odd.aura('glimmer', {
      'glimmer.cmp': '<aura:component/>\n',
      'glimmer.css': new Uint8Array([0x61, 0xc3, 0x28, 0x0a]),
    });
    odd.aura('wick', { 'wick.cmp': '<aura:component/>\n', 'wick.css': '(hidden)' });
    const read = analyseSource(odd.tree, odd.listed, { apex: reader });
    expect(said(read)).toEqual([]);
    expect(codes(read.issues)).toEqual(['error XML_NOT_UTF8', 'warning CODE_HIDDEN']);
    expect(read.issues.map((one) => one.details?.['path'])).toEqual(['aura/glimmer/glimmer.css', 'aura/wick/wick.css']);
  });

  it('keeps what it read of a file it cannot read to its end, and counts the file for its reader', () => {
    const source = project();
    const folder = source.aura('panel', {
      'panel.cmp': '<aura:component controller="Ctrl">\n    <c:other/>\n    <!-- open\n    <c:late/>\n',
      'panelController.js': "({ a: function (c) { c.get('c.one'); var open = 'c.two\n c.get('c.three'); } })\n",
      'panelHelper.js': new Uint8Array([0x61, 0xc3, 0x28, 0x0a]),
      'panel.design': new Uint8Array([0x61, 0xc3, 0x28, 0x0a]),
    });
    source.aura('empty', { 'empty.css': '.THIS {}\n' });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'panel.cmp:1:29 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'panel.cmp:2:8 references null [other] confirmed unresolved tag',
      'panelController.js:1:31 calls ApexClass:ctrl#method:one(id) [one] probable resolved text',
    ]);
    expect(codes(analysis.issues)).toEqual([
      'error XML_NOT_UTF8',
      'error XML_NOT_UTF8',
      'warning FILE_NOT_READ',
      'warning FILE_NOT_READ',
    ]);
    expect(warned(analysis).slice(2)).toEqual([
      'FILE_NOT_READ panel.cmp:3:5 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
      'FILE_NOT_READ panelController.js:1:49 a string is not closed, so the file was not read beyond it. What it names after that is not known.',
    ]);
    expect(analysis.issues.slice(0, 2).map((one) => one.details?.['path'])).toEqual([
      `${folder}/panel.design`,
      `${folder}/panelHelper.js`,
    ]);
    // One component is read by each reader, and the bundle with only a style sheet by none (decision record 0199).
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 2 },
      { origin: 'parser:markup', components: 1, failedFiles: 2 },
    ]);
    expect(analysis.work[0]?.failedFiles).toBe(0);
    expect(analysis.components.find((one) => one.key === key('AuraDefinitionBundle', 'empty'))).toMatchObject({
      attrs: null,
      references: [],
    });
  });

  it('reads no file that holds only (hidden), and keeps what the others name', () => {
    const source = project();
    const folder = source.aura('panel', {
      'panel.cmp': '<aura:component controller="Ctrl"/>\n',
      // After a byte order mark, and with white space around it, as a file can be written.
      'panelController.js': '\uFEFF(hidden)\r\n',
      'panelHelper.js': '  (hidden)  \n',
    });
    source.aura('other', { 'other.cmp': '(hidden)', 'otherController.js': '(hidden)' });
    // Where the markup is hidden, the controller it names is not known, so a string of the JavaScript calls nothing.
    source.aura('alone', {
      'alone.cmp': '(hidden)',
      'aloneController.js': "({ a: function (c) { c.get('c.one'); } })\n",
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual(['panel.cmp:1:29 references ApexClass:ctrl [Ctrl] confirmed resolved attribute']);
    expect(codes(analysis.issues)).toEqual(['warning CODE_HIDDEN', 'warning CODE_HIDDEN', 'warning CODE_HIDDEN']);
    expect(analysis.issues.map((one) => [one.componentKey, one.details, one.message])).toEqual([
      [
        key('AuraDefinitionBundle', 'alone'),
        { path: 'aura/alone/alone.cmp', count: 1, paths: ['aura/alone/alone.cmp'] },
        'aura/alone/alone.cmp holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. What it names is not known, so what the Aura component refers to is known only in part.',
      ],
      [
        key('AuraDefinitionBundle', 'other'),
        { path: 'aura/other/other.cmp', count: 2, paths: ['aura/other/other.cmp', 'aura/other/otherController.js'] },
        'aura/other/other.cmp and 1 file more hold "(hidden)" in the place of their texts, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Aura component is not analysed, so what it refers to is not known.',
      ],
      [
        key('AuraDefinitionBundle', 'panel'),
        {
          path: `${folder}/panelController.js`,
          count: 2,
          paths: [`${folder}/panelController.js`, `${folder}/panelHelper.js`],
        },
        `${folder}/panelController.js and 1 file more hold "(hidden)" in the place of their texts, as Salesforce hands out a file of a component of a managed package whose content it does not show. What they name is not known, so what the Aura component refers to is known only in part.`,
      ],
    ]);
    expect(analysis.components.find((one) => one.key === key('AuraDefinitionBundle', 'other'))?.attrs).toBeNull();
    expect(analysis.components.find((one) => one.key === key('AuraDefinitionBundle', 'alone'))?.attrs).toEqual({});
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 1, failedFiles: 0 },
    ]);
  });

  it('warns about a controller of a form it does not know', () => {
    const source = project();
    source.aura('panel', {
      'panel.cmp': '<aura:component controller="a.b.c">\n</aura:component>\n',
      'panelHelper.js': "({ a: function (c) { c.get('c.one'); } })\n",
    });
    source.aura('other', { 'other.cmp': '<aura:component controller="{!v.controller}"/>\n' });
    source.aura('third', {
      'third.cmp': '<div controller="Ctrl" extends="c:other"><aura:component controller="Ctrl"/></div>\n',
    });
    // `c` is the default namespace, of the project.
    source.aura('fourth', { 'fourth.cmp': '<aura:component controller="c.Ctrl"/>\n' });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual(['fourth.cmp:1:31 references ApexClass:ctrl [Ctrl] confirmed resolved attribute']);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ other.cmp:1:29 "{!v.controller}" names no Apex class in a form that is known here.',
      'NAME_NOT_READ panel.cmp:1:29 "a.b.c" names no Apex class in a form that is known here.',
    ]);
  });
});
