/**
 * What a Visualforce page refers to (decision record 0096): the classes and the object that its first element names,
 * and the Visualforce components, the static resources and the pages of the rest of its file (decision record 0205),
 * with its labels and the pages it includes (decision record 0208) and the Lightning components it starts (decision
 * records 0209 and 0210). A Visualforce component is read the same way (decision record 0198). The reader of markup is
 * held by `extraction-markup.test.ts`.
 *
 * The first part runs on the fixture project and is measured with its answer key. The second runs on small pages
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

const isPage = (key: string): boolean => key.startsWith('ApexPage:');
const isComponent = (key: string): boolean => key.startsWith('ApexComponent:');

const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  return `${reference.from} ${file}:${String(line)}:${String(column)}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

/**
 * The references of the pages of a source, or of what `of` takes, as `file:line:column kind target [name] tier
 * resolution via`.
 */
const said = (analysis: SourceAnalysis, of = isPage): string[] =>
  analysis.components
    .filter((one) => of(one.key))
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

/** Holds every reference of the pages of a source, or of what `of` takes, against its file: at its place stands its name. */
function expectNamesAtTheirPlaces(source: ApexSource, analysis: SourceAnalysis, of = isPage): void {
  for (const component of analysis.components.filter((one) => of(one.key))) {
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

describe('the Visualforce pages of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.file.endsWith('.page'));
  let analysis: SourceAnalysis;
  let references: readonly Reference[];

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, { apex: reader });
    references = analysis.components.filter((one) => isPage(one.key)).flatMap((one) => one.references);
  });

  it('gives every reference of the key of the two pages, at its place and tier, and no other', () => {
    expect(keyed).toHaveLength(4);
    expect(keyed.filter((one) => one.stretch)).toEqual([]);
    const wanted = keyed.map((one) =>
      `${one.from} ${one.id} ${one.via} ${one.tier}`.replace(` ${one.id} `, ` ${one.id.replace(/ /g, '')} `),
    );
    expect(references.map(idOf).sort()).toEqual(wanted.sort());
    for (const reference of references) expect(reference.origin).toBe('parser:markup');
  });

  it('reports none of them where the key forbids a reference, and warns about nothing', () => {
    const forbidden = answers.negatives.filter((one) => one.file.endsWith('.page'));
    expect(forbidden).toHaveLength(6);
    for (const negative of forbidden) {
      const hit = references.filter(
        (one) => one.location?.file === negative.file && one.location.line === negative.line && one.to === negative.not,
      );
      expect(hit.map(idOf), `${negative.file}:${String(negative.line)}`).toEqual([]);
    }
    // Nothing but the first line of a page gives a reference: no merge field does.
    expect(references.filter((one) => one.location?.line !== 1)).toEqual([]);
    expect(analysis.issues.filter((one) => one.componentKey !== null && isPage(one.componentKey))).toEqual([]);
  });

  it('counts the pages for the reader of markup, and has the type among those an answer counts as read in part', () => {
    // Two Lightning web components and the two Aura components, and for the markup the two pages and the Visualforce
    // component (decision record 0198).
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 4, failedFiles: 0 },
      { origin: 'parser:markup', components: 7, failedFiles: 0 },
    ]);
    expect(analysis.types).not.toContain('ApexPage');
    expect(analysis.readInPart).toEqual([
      'ApexComponent',
      'ApexPage',
      'AuraDefinitionBundle',
      'LightningComponentBundle',
    ]);
    // A page that was read has an empty set of attributes (decision record 0100).
    expect(analysis.components.find((one) => one.key === key('ApexPage', 'InvoiceList'))?.attrs).toEqual({});
  });

  it('gives the same references where the code of the classes is not read', async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    const without = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components);
    expect(without.components.filter((one) => isPage(one.key))).toEqual(
      analysis.components.filter((one) => isPage(one.key)),
    );
  });
});

/** A source with an object and three classes, one of them with an inner class and one of a package. */
function project(): ApexSource {
  const source = new ApexSource();
  source.object('Invoice__c', '<label>Invoice</label>');
  source.apexClass('Ctrl', 'public class Ctrl {\n    public class Inner {}\n    public String name { get; set; }\n}\n');
  source.apexClass('Ext', 'public class Ext {\n    public Ext(ApexPages.StandardController controller) {}\n}\n');
  source.apexClass('pkg__Shared', 'global class Shared {}\n');
  return source;
}

describe('the analysis of a Visualforce page', () => {
  it('refers to its controller, in each form of the name of a class', () => {
    const source = project();
    source.page('One', '<apex:page controller="Ctrl">\n</apex:page>\n');
    // A class of a package, named as code names it, and an inner class.
    source.page('Two', '<apex:page controller="pkg.Shared"/>\n');
    source.page('Three', '<apex:page controller="Ctrl.Inner"/>\n');
    // A class the snapshot does not hold, and one of a package it does not hold.
    source.page('Four', '<apex:page controller="Missing"/>\n');
    source.page('Five', '<apex:page controller="other.Thing"/>\n');
    // Where the class is there and the inner class is not known, the page refers to the class.
    source.page('Six', '<apex:page controller="Ctrl.Missing"/>\n');
    // The name of a class is read in any case of letters, and so are those of the element and of the attribute.
    source.page('Seven', '<Apex:Page\n    CONTROLLER=" ctrl "\n    showHeader="false">\n</Apex:Page>\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'Five.page:1:24 references ApexClass:other__thing [other.Thing] confirmed external attribute',
      'Four.page:1:24 references null [Missing] confirmed unresolved attribute',
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'Seven.page:2:18 references ApexClass:ctrl [ctrl] confirmed resolved attribute',
      'Six.page:1:24 references ApexClass:ctrl [Ctrl.Missing] confirmed resolved attribute',
      'Three.page:1:24 references ApexClass:ctrl#inner:inner [Ctrl.Inner] confirmed resolved attribute',
      'Two.page:1:24 references ApexClass:pkg__shared [pkg.Shared] confirmed resolved attribute',
    ]);
    expect(analysis.issues).toEqual([]);
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 7, failedFiles: 0 });
  });

  it('refers to the class of an inner class whose code is not read', () => {
    const source = project();
    // A class of a package, whose code Salesforce hides, and one that is no Apex.
    source.apexClass('pkg__Hidden', '(hidden)');
    source.apexClass('Torn', 'public class Torn {\n    public class Inner {\n');
    source.page('One', '<apex:page controller="Ctrl.Inner" extensions="pkg__Hidden.Part, Torn.Inner, pkg.Hidden"/>\n');
    // Classes that the source lists and holds no file of.
    source.listed.push({ type: 'ApexClass', fullName: 'Bare', files: [] });
    source.listed.push({ type: 'ApexClass', fullName: 'pkg__Bare', files: [] });
    source.page('Two', '<apex:page controller="Bare" extensions="pkg.Bare, Bare.Inner"/>\n');
    const withReader = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(withReader)).toEqual([
      'One.page:1:24 references ApexClass:ctrl#inner:inner [Ctrl.Inner] confirmed resolved attribute',
      'One.page:1:48 references ApexClass:pkg__hidden [pkg__Hidden.Part] confirmed resolved attribute',
      'One.page:1:66 references ApexClass:torn [Torn.Inner] confirmed resolved attribute',
      'One.page:1:78 references ApexClass:pkg__hidden [pkg.Hidden] confirmed resolved attribute',
      'Two.page:1:24 references ApexClass:bare [Bare] confirmed resolved attribute',
      'Two.page:1:42 references ApexClass:pkg__bare [pkg.Bare] confirmed resolved attribute',
      'Two.page:1:52 references ApexClass:bare [Bare.Inner] confirmed resolved attribute',
    ]);
    // Without a reader of Apex no inner class is known, and each name stands for its class.
    const without = analyseSource(source.tree, source.listed);
    expect(said(without)).toEqual([
      'One.page:1:24 references ApexClass:ctrl [Ctrl.Inner] confirmed resolved attribute',
      ...said(withReader).slice(1),
    ]);
    expect(warned(without)).toEqual([]);
  });

  it('reads the names of a page of a package in the namespace of the page', () => {
    const source = project();
    source.object('ns__Thing__c', '<label>Thing</label>');
    source.apexClass('ns__Ctrl', 'global class Ctrl {\n    global class Inner {}\n}\n');
    source.apexClass('ns__Hidden', '(hidden)');
    // `Ctrl` is the class of the package, also where the org has a class of that name. `Ext` and `Invoice__c` are
    // of the org and not of the package, and a page of a package names nothing of the org.
    source.page('ns__One', '<apex:page controller="Ctrl" extensions="Ext, Ctrl.Inner, Hidden.Part, Ext.Inner"/>\n');
    // An inner class of a class of the org is none of the package either.
    source.apexClass('Mine', 'public class Mine {\n    public class Part {}\n}\n');
    source.page('ns__Eight', '<apex:page controller="Mine.Part"/>\n');
    // A name with a prefix is taken as written: that of the package itself, and that of another.
    source.page('ns__Two', '<apex:page controller="ns.Ctrl" extensions="pkg.Shared, ns__Hidden, other.Thing"/>\n');
    source.page('ns__Three', '<apex:page standardController="Thing__c"/>\n');
    source.page('ns__Four', '<apex:page standardController="Invoice__c"/>\n');
    source.page('ns__Five', '<apex:page standardController="Account"/>\n');
    source.page('ns__Six', '<apex:page standardController="ns__Thing__c"/>\n');
    source.page('ns__Seven', '<apex:page standardController="pkg__Thing__c"/>\n');
    // A page of the org reads the same names as its own.
    source.page('Mine', '<apex:page standardController="Thing__c" extensions="Ctrl, Hidden"/>\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'Mine.page:1:32 references null [Thing__c] confirmed unresolved attribute',
      'Mine.page:1:54 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'Mine.page:1:60 references null [Hidden] confirmed unresolved attribute',
      'ns__Eight.page:1:24 references ApexClass:mine__part [Mine.Part] confirmed external attribute',
      'ns__Five.page:1:32 references CustomObject:account [Account] confirmed external attribute',
      'ns__Four.page:1:32 references CustomObject:ns__invoice__c [Invoice__c] confirmed external attribute',
      'ns__One.page:1:24 references ApexClass:ns__ctrl [Ctrl] confirmed resolved attribute',
      'ns__One.page:1:42 references ApexClass:ns__ext [Ext] confirmed external attribute',
      'ns__One.page:1:47 references ApexClass:ns__ctrl#inner:inner [Ctrl.Inner] confirmed resolved attribute',
      'ns__One.page:1:59 references ApexClass:ns__hidden [Hidden.Part] confirmed resolved attribute',
      'ns__One.page:1:72 references ApexClass:ext__inner [Ext.Inner] confirmed external attribute',
      'ns__Seven.page:1:32 references CustomObject:pkg__thing__c [pkg__Thing__c] confirmed external attribute',
      'ns__Six.page:1:32 references CustomObject:ns__thing__c [ns__Thing__c] confirmed resolved attribute',
      'ns__Three.page:1:32 references CustomObject:ns__thing__c [Thing__c] confirmed resolved attribute',
      'ns__Two.page:1:24 references ApexClass:ns__ctrl [ns.Ctrl] confirmed resolved attribute',
      'ns__Two.page:1:45 references ApexClass:pkg__shared [pkg.Shared] confirmed resolved attribute',
      'ns__Two.page:1:57 references ApexClass:ns__hidden [ns__Hidden] confirmed resolved attribute',
      'ns__Two.page:1:69 references ApexClass:other__thing [other.Thing] confirmed external attribute',
    ]);
    expect(codes(analysis.issues)).toEqual(['warning APEX_NO_CODE']);
  });

  it('refers to each extension of the list, and to the object of the standard controller', () => {
    const source = project();
    source.page(
      'One',
      '<apex:page standardController="Invoice__c" extensions="Ext, Ctrl ,pkg.Shared,,Ctrl.Inner," recordSetVar="invoices">\n</apex:page>\n',
    );
    // An object that every org has, one of a package, and a custom one that no file defines.
    source.page('Two', '<apex:page standardController="Account" extensions="Ext,Ext"/>\n');
    source.page('Three', '<apex:page standardController="pkg__Thing__c"/>\n');
    source.page('Four', '<apex:page standardcontroller=" Missing__c "/>\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'Four.page:1:33 references null [Missing__c] confirmed unresolved attribute',
      'One.page:1:32 references CustomObject:invoice__c [Invoice__c] confirmed resolved attribute',
      'One.page:1:56 references ApexClass:ext [Ext] confirmed resolved attribute',
      'One.page:1:61 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:1:67 references ApexClass:pkg__shared [pkg.Shared] confirmed resolved attribute',
      'One.page:1:79 references ApexClass:ctrl#inner:inner [Ctrl.Inner] confirmed resolved attribute',
      'Three.page:1:32 references CustomObject:pkg__thing__c [pkg__Thing__c] confirmed external attribute',
      'Two.page:1:32 references CustomObject:account [Account] confirmed external attribute',
      // A class that is named twice is referred to twice, each at its place.
      'Two.page:1:53 references ApexClass:ext [Ext] confirmed resolved attribute',
      'Two.page:1:57 references ApexClass:ext [Ext] confirmed resolved attribute',
    ]);
    expect(warned(analysis)).toEqual([]);
  });

  it('warns about a name of a form it does not know, and takes an empty value for none', () => {
    const source = project();
    source.page(
      'One',
      '<apex:page controller="a.b.c" extensions="Ext, two words, {!ext}, Ctrl, Ctrl., .Ext">\n</apex:page>\n',
    );
    // A list is only what `extensions` holds.
    source.page('Two', '<apex:page controller="Ctrl, Ext" standardController=" Schema.Account "/>\n');
    source.page('Three', '<apex:page controller="{!controller}" standardController="Account, Contact"/>\n');
    source.page('Four', '<apex:page controller="" extensions=" , " standardController="  " action="{!init}"/>\n');
    // An attribute without a value.
    source.page('Five', '<apex:page controller extensions standardController>\n</apex:page>\n');
    // A long value is shown by its start.
    source.page('Six', `<apex:page controller="{!${'a'.repeat(70)}}"/>\n`);
    source.page('Seven', `<${'a'.repeat(70)} controller="Ctrl"/>\n`);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'One.page:1:43 references ApexClass:ext [Ext] confirmed resolved attribute',
      'One.page:1:67 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:1:24 "a.b.c" names no Apex class in a form that is known here.',
      'NAME_NOT_READ One.page:1:48 "two words" names no Apex class in a form that is known here.',
      'NAME_NOT_READ One.page:1:59 "{!ext}" names no Apex class in a form that is known here.',
      'NAME_NOT_READ One.page:1:73 "Ctrl." names no Apex class in a form that is known here.',
      'NAME_NOT_READ One.page:1:80 ".Ext" names no Apex class in a form that is known here.',
      `NAME_NOT_READ Seven.page:1:2 the first element of the page is "${'a'.repeat(60)}" and not "apex:page", so the controllers it names are not known. Nothing is read of it.`,
      `NAME_NOT_READ Six.page:1:24 "{!${'a'.repeat(58)}" names no Apex class in a form that is known here.`,
      'NAME_NOT_READ Three.page:1:24 "{!controller}" names no Apex class in a form that is known here.',
      'NAME_NOT_READ Three.page:1:59 "Account, Contact" names no object in a form that is known here.',
      'NAME_NOT_READ Two.page:1:24 "Ctrl, Ext" names no Apex class in a form that is known here.',
      'NAME_NOT_READ Two.page:1:56 "Schema.Account" names no object in a form that is known here.',
    ]);
  });

  it('reads of the rest of a page only the components, the pages and the labels it names, and nothing else', () => {
    const source = project();
    source.object('Other__c', '<label>Other</label>');
    source.page(
      'One',
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!-- <apex:page controller="Ext"> -->',
        '<apex:page controller="Ctrl" action="{!Ext}" title="{!$Label.Greeting} {!$ObjectType.Other__c.label}">',
        '    <apex:outputField value="{!Other__c.Name}"/>',
        '    <apex:include pageName="Two"/>',
        '    <c:panel controller="Ext" standardController="Other__c" extensions="Ext"/>',
        '    <apex:page controller="Ext" standardController="Other__c"/>',
        '    <script>var name = "{!$RemoteAction.Ext.load}";</script>',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    // The tag of a component the snapshot does not hold refers to it, unresolved, and what the tag names is not read.
    // So do the page it includes and the label of its title (decision record 0208).
    expect(said(analysis)).toEqual([
      'One.page:3:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:6:8 references null [panel] confirmed unresolved tag',
      'One.page:5:29 references null [Two] confirmed unresolved attribute',
      'One.page:3:62 references null [Greeting] confirmed unresolved merge-field',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('refers to the Visualforce components it holds and to the static resources and the pages its expressions name', () => {
    const source = project();
    const candle = source.file(
      'staticresources/Candle.resource-meta.xml',
      xml('StaticResource', '<cacheControl>Private</cacheControl>', '<contentType>text/css</contentType>'),
    );
    source.listed.push({ type: 'StaticResource', fullName: 'Candle', files: [candle] });
    source.component('Lantern', '<apex:component/>\n');
    source.page('Taper', '<apex:page/>\n');
    source.page(
      'One',
      [
        '<apex:page controller="Ctrl">',
        '    <apex:stylesheet value="{!URLFOR($Resource.Candle, \'css/wax.css\')}"/>',
        '    <c:Lantern title="{!$Page.Taper}"/>',
        '    <C:lantern>{!$RESOURCE.ns__Shade} {!$page.taper} {!$Page.Beacon}</C:lantern>',
        '    <apex:outputText value="{!IF(true, \'$Resource.Glimmer\', $Resource.Candle)}"/>',
        '    <apex:outputText value="{!&quot;$Page.Taper&quot; + $Resource.Candle}"/>',
        '    <script>var wick = "{!$Resource.Candle}";</script>',
        '    <!-- {!$Page.Taper} <c:Glimmer/> -->',
        '    $Resource.Glimmer {!wick$Resource.Glimmer} <c:Lantern/>',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis).filter((one) => one.startsWith('One.'))).toEqual([
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      // A tag is read in any case of letters, and not in a comment.
      'One.page:3:8 references ApexComponent:lantern [Lantern] confirmed resolved tag',
      'One.page:4:8 references ApexComponent:lantern [lantern] confirmed resolved tag',
      'One.page:9:51 references ApexComponent:lantern [Lantern] confirmed resolved tag',
      // An expression is read wherever it stands, also in a script and in a comment, and a string in it names nothing.
      'One.page:2:48 references StaticResource:candle [Candle] confirmed resolved merge-field',
      // A resource of a package holds the prefix of its package.
      'One.page:4:28 references StaticResource:ns__shade [ns__Shade] confirmed external merge-field',
      'One.page:5:71 references StaticResource:candle [Candle] confirmed resolved merge-field',
      'One.page:6:67 references StaticResource:candle [Candle] confirmed resolved merge-field',
      'One.page:7:37 references StaticResource:candle [Candle] confirmed resolved merge-field',
      'One.page:3:31 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:4:47 references ApexPage:taper [taper] confirmed resolved merge-field',
      'One.page:4:62 references null [Beacon] confirmed unresolved merge-field',
      'One.page:8:18 references ApexPage:taper [Taper] confirmed resolved merge-field',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('warns about a tag of another namespace and an expression of another form, and reads nothing after a stop', () => {
    const source = project();
    source.page('Taper', '<apex:page/>\n');
    source.page(
      'One',
      [
        '<apex:page controller="Ctrl">',
        '    <kiln:Lamp/> <c:Lamp.Wick/> <apex:outputText/> <Chatter:feed/> <flow:interview/>',
        '    <apex:image url="{!$Resource}" alt="{!$Resource.Candle.css}" title="{!$Resource[\'Candle\']}"/>',
        '    <apex:outputLink value="{!$Page[\'Taper\']}">{!$Page.Taper.Name} {!$Pages.Taper} {!$ResourceX.Candle}</apex:outputLink>',
        '    {!$Page.Taper',
        '    <!-- open',
        '    <c:Lamp/> {!$Page.Taper}',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    // Neither the expression that is not closed nor what stands after the comment is read.
    expect(said(analysis).filter((one) => one.startsWith('One.'))).toEqual([
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:2:6 the tag "kiln:Lamp" is of a namespace or of a form that is not known here, so the Visualforce component it names is not known.',
      'NAME_NOT_READ One.page:2:19 the tag "c:Lamp.Wick" is of a namespace or of a form that is not known here, so the Visualforce component it names is not known.',
      'MERGE_FIELD_NOT_CLOSED One.page:5:5 the expression "{!$Page.Taper" is not closed. Nothing is read of it.',
      'NAME_NOT_READ One.page:3:24 the expression "$Resource" names no static resource in a form that is known here.',
      'NAME_NOT_READ One.page:3:43 the expression "$Resource.Candle.css" names no static resource in a form that is known here.',
      'NAME_NOT_READ One.page:3:75 the expression "$Resource[\'Candle\']" names no static resource in a form that is known here.',
      'NAME_NOT_READ One.page:4:31 the expression "$Page[\'Taper\']" names no page in a form that is known here.',
      'NAME_NOT_READ One.page:4:50 the expression "$Page.Taper.Name" names no page in a form that is known here.',
      'FILE_NOT_READ One.page:6:5 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
    ]);
  });

  it('steps over strings, reads the first start tag too, and warns about an expression that is not closed', () => {
    const source = project();
    source.component('Lantern', '<apex:component/>\n');
    source.page('Taper', '<apex:page/>\n');
    source.page(
      'One',
      [
        '<apex:page controller="Ctrl" title="{!$Page.Taper}">',
        "    <apex:outputText value=\"{!IF(true, 'a}\\'b', $Page.Taper)}\"/>",
        '    <apex:outputText value="{!&apos;$Page.Lamp&apos; + &#x22;$Page.Wick&#X22; + $Page.Taper}"/>',
        '    <script>var lamp = "<c:Lantern/>";</script>',
        '    <apex:outputText value="{!IF(true, \'a)}"/> {!$Page.Taper {!$Page.Taper}',
        '    <c:Lantern/>',
        '    <apex:outputText value="open',
        '    <c:Lantern/> {!$Page.Taper}',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    // A tag in a script and what stands after the tag that is not closed are not read.
    expect(said(analysis).filter((one) => one.startsWith('One.'))).toEqual([
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:6:8 references ApexComponent:lantern [Lantern] confirmed resolved tag',
      'One.page:1:45 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:2:55 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:3:87 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:5:70 references ApexPage:taper [Taper] confirmed resolved merge-field',
    ]);
    // A string whose quote is not closed runs to the end of what is read, and a brace outside a string ends an
    // expression: neither expression is read, and the next one is looked for after the start of each.
    expect(warned(analysis)).toEqual([
      'MERGE_FIELD_NOT_CLOSED One.page:5:29 the expression "{!IF(true, \'a)}"/> {!$Page.Taper {!$Page.Taper}" is not closed. Nothing is read of it.',
      'MERGE_FIELD_NOT_CLOSED One.page:5:48 the expression "{!$Page.Taper {!$Page.Taper}" is not closed. Nothing is read of it.',
      'FILE_NOT_READ One.page:7:5 a tag is not closed, so the file was not read beyond it. What it names after that is not known.',
    ]);
  });

  it('reads the components, the static resources and the pages that a page of a package names in its namespace', () => {
    const source = project();
    source.component('kiln__Glow', '<apex:component/>\n');
    source.page('kiln__Taper', '<apex:page/>\n');
    source.page(
      'kiln__Beacon',
      [
        '<apex:page>',
        '    <c:Glow/> <c:Lantern/>',
        '    {!$Resource.Wick} {!$Resource.ns__Shade} {!$Page.kiln__Taper} {!$Page.Taper}',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis).filter((one) => one.startsWith('kiln__Beacon.'))).toEqual([
      'kiln__Beacon.page:2:8 references ApexComponent:kiln__glow [Glow] confirmed resolved tag',
      'kiln__Beacon.page:2:18 references ApexComponent:kiln__lantern [Lantern] confirmed external tag',
      'kiln__Beacon.page:3:17 references StaticResource:kiln__wick [Wick] confirmed external merge-field',
      // A name with a prefix of its own is taken as written.
      'kiln__Beacon.page:3:35 references StaticResource:ns__shade [ns__Shade] confirmed external merge-field',
      'kiln__Beacon.page:3:54 references ApexPage:kiln__taper [kiln__Taper] confirmed resolved merge-field',
      'kiln__Beacon.page:3:75 references ApexPage:kiln__taper [Taper] confirmed resolved merge-field',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('refers to the labels its expressions name, and to no label of Salesforce (decision record 0208)', () => {
    const source = project();
    source.labels('Lantern_Hint', 'Taper_Help');
    source.page(
      'One',
      [
        '<apex:page controller="Ctrl" title="{!$Label.Lantern_Hint}">',
        '    <apex:outputText value="{!$LABEL.taper_help} {!$Label.c.Lantern_Hint} {!$Label.kiln.Wick_Hint}"/>',
        '    <apex:outputText value="{!$Label.kiln__Wick_Hint} {!$Label.site.site_login} {!$Label.Site.Glow_Note}"/>',
        "    <script>var hint = '{!JSENCODE($Label.Lantern_Hint)}';</script>",
        "    {!IF(true, '$Label.Glow_Note', $Label.Beacon_Text)} {!wick$Label.Glow_Note}",
        "    {!$Label} {!$Label['Taper_Help']} {!$Label.kiln.Wick_Hint.Glow} {!$Label.Taper_Help[0]}",
        '</apex:page>',
        '',
      ].join('\n'),
    );
    // A page of a package names a label of its package without the prefix, also with the namespace `c`.
    source.page(
      'kiln__Beacon',
      '<apex:page>\n    {!$Label.Wick_Hint} {!$Label.c.Wick_Hint} {!$Label.Lantern_Hint} {!$Label.ns.Glow_Note}\n</apex:page>\n',
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'kiln__Beacon.page:2:14 references CustomLabel:kiln__wick_hint [Wick_Hint] confirmed external merge-field',
      'kiln__Beacon.page:2:34 references CustomLabel:kiln__wick_hint [c.Wick_Hint] confirmed external merge-field',
      'kiln__Beacon.page:2:56 references CustomLabel:kiln__lantern_hint [Lantern_Hint] confirmed external merge-field',
      'kiln__Beacon.page:2:79 references CustomLabel:ns__glow_note [ns.Glow_Note] confirmed external merge-field',
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:1:46 references CustomLabel:lantern_hint [Lantern_Hint] confirmed resolved merge-field',
      // A label is read in any case of letters, and `c` is the namespace of the org.
      'One.page:2:38 references CustomLabel:taper_help [taper_help] confirmed resolved merge-field',
      'One.page:2:59 references CustomLabel:lantern_hint [c.Lantern_Hint] confirmed resolved merge-field',
      // A label of a package, by its namespace or by its prefix.
      'One.page:2:84 references CustomLabel:kiln__wick_hint [kiln.Wick_Hint] confirmed external merge-field',
      'One.page:3:38 references CustomLabel:kiln__wick_hint [kiln__Wick_Hint] confirmed external merge-field',
      // An expression in a script is read, and a string in an expression names nothing.
      'One.page:4:43 references CustomLabel:lantern_hint [Lantern_Hint] confirmed resolved merge-field',
      'One.page:5:43 references null [Beacon_Text] confirmed unresolved merge-field',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:6:7 the expression "$Label" names no label in a form that is known here.',
      'NAME_NOT_READ One.page:6:17 the expression "$Label[\'Taper_Help\']" names no label in a form that is known here.',
      'NAME_NOT_READ One.page:6:41 the expression "$Label.kiln.Wick_Hint.Glow" names no label in a form that is known here.',
      'NAME_NOT_READ One.page:6:71 the expression "$Label.Taper_Help[0]" names no label in a form that is known here.',
    ]);
  });

  it('refers to the page that apex:include includes and to the template of apex:composition (decision record 0208)', () => {
    const source = project();
    source.page('Taper', '<apex:page/>\n');
    source.page('kiln__Glow', '<apex:page/>\n');
    source.page(
      'One',
      [
        '<apex:page controller="Ctrl">',
        '    <apex:composition template="Taper">',
        '        <apex:include pageName=" Taper "/> <APEX:INCLUDE PAGENAME="kiln__Glow"/> <apex:include pageName="Beacon"/>',
        '        <apex:include pageName="{!$Page.Taper}"/> <apex:include pageName="{!wick}"/> <apex:include pageName=""/>',
        '    </apex:composition>',
        '    <apex:composition template="{!$Site.Template}"/> <apex:composition template="/apex/Taper"/>',
        '    <apex:include pageName="kiln.Glow"/> <c:panel pageName="Taper"/> <apex:outputLink template="Taper"/>',
        '    <!-- <apex:include pageName="Taper"/> -->',
        '    <apex:include pageName="Taper" rendered="{!$Page.Wick}"/> <apex:outputLink value="{!$Page.Taper}"/>',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    // A page of a package includes a page of its package by the name without the prefix.
    source.page('kiln__Beacon', '<apex:page>\n    <apex:include pageName="Glow"/>\n</apex:page>\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    // Only `pageName` of `apex:include` and `template` of `apex:composition` name a page. An expression there is read
    // as any other, and a page it names is included, also by `$Page`.
    expect(said(analysis)).toEqual([
      'kiln__Beacon.page:2:29 references ApexPage:kiln__glow [Glow] confirmed resolved attribute',
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:7:45 references null [panel] confirmed unresolved tag',
      'One.page:9:54 references null [Wick] confirmed unresolved merge-field',
      'One.page:9:95 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:2:33 references ApexPage:taper [Taper] confirmed resolved attribute',
      'One.page:3:34 references ApexPage:taper [Taper] confirmed resolved attribute',
      'One.page:3:68 references ApexPage:kiln__glow [kiln__Glow] confirmed resolved attribute',
      'One.page:3:106 references null [Beacon] confirmed unresolved attribute',
      'One.page:9:29 references ApexPage:taper [Taper] confirmed resolved attribute',
      'One.page:4:41 references ApexPage:taper [Taper] confirmed resolved attribute',
    ]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:6:82 "/apex/Taper" names no page in a form that is known here.',
      'NAME_NOT_READ One.page:7:29 "kiln.Glow" names no page in a form that is known here.',
    ]);
  });

  it('refers to the application that $Lightning.use starts and the component $Lightning.createComponent creates (decision records 0209 and 0210)', () => {
    const source = project();
    source.aura('Lantern_App', { 'Lantern_App.app': '<aura:application extends="ltng:outApp"/>\n' });
    source.aura('glowCard', { 'glowCard.cmp': '<aura:component/>\n' });
    source.bundle('lampCard', {
      'lampCard.js':
        "import { LightningElement } from 'lwc';\nexport default class LampCard extends LightningElement {}\n",
      'lampCard.html': '<template></template>\n',
    });
    source.page(
      'One',
      [
        '<apex:page>',
        '    <apex:includeLightning/>',
        '    <script>',
        '        $Lightning.use("c:Lantern_App", function() {',
        "            $Lightning.createComponent('c:glowCard', {}, 'here');",
        '            $Lightning.createComponent("C:lampCard", {}, "there");',
        "            $Lightning.createComponent(\"lightning:button\", { label: 'Go' }, 'there');",
        '        });',
        '        $Lightning.use(namespace + ":Lantern_App", function() {});',
        "        $Lightning.use(\"{!namespace}\" + ':Lantern_App', go); window.$Lightning.use('c:Wick_App', go);",
        "        $Lightning . createComponent ( '{!namespace}:Ignite' , {}, 'x');",
        '        $Lightning.createComponent(compName, {}, \'x\'); $Lightning.use("kiln:Wick_App", go);',
        '        $Lightning.use("c:" + app, go); my$Lightning.use("c:Wick_App"); $Lightning.use();',
        '    </script>',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    // A page of a package starts an application of its package, and a call the text does not close names nothing.
    source.page(
      'kiln__Beacon',
      [
        '<apex:page>',
        '    <script>$Lightning.use("c:Lantern_App", go); $Lightning.createComponent(ns + ":glowCard", {}, go);</script>',
        '    <script>$Lightning.use("Kiln:Lantern_App", go); $Lightning.createComponent("sconce:glowCard", {}, go);</script>',
        '    <script>$Lightning.createComponent("kiln:glowCard", {}, go);</script>',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    source.page('Two', "<apex:page>\n    <script>$Lightning.use('c:Lantern_App'</script>\n</apex:page>\n");
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'kiln__Beacon.page:2:31 references AuraDefinitionBundle:kiln__lantern_app [Lantern_App] confirmed external text',
      'kiln__Beacon.page:2:84 references AuraDefinitionBundle:kiln__glowcard [glowCard] probable external text',
      // A page of a package names a component of its package by the namespace of the package too (decision record 0210).
      'kiln__Beacon.page:3:34 references AuraDefinitionBundle:kiln__lantern_app [Lantern_App] confirmed external text',
      'kiln__Beacon.page:4:46 references AuraDefinitionBundle:kiln__glowcard [glowCard] confirmed external text',
      'One.page:4:27 references AuraDefinitionBundle:lantern_app [Lantern_App] confirmed resolved text',
      // A component is of Aura, or a Lightning web component where the snapshot defines only that.
      'One.page:5:43 references AuraDefinitionBundle:glowcard [glowCard] confirmed resolved text',
      'One.page:6:43 references LightningComponentBundle:lampcard [lampCard] confirmed resolved text',
      // A namespace that the code builds is the page's own, and the name is `probable`.
      'One.page:9:38 references AuraDefinitionBundle:lantern_app [Lantern_App] probable resolved text',
      'One.page:10:43 references AuraDefinitionBundle:lantern_app [Lantern_App] probable resolved text',
      'One.page:10:87 references null [Wick_App] confirmed unresolved text',
      'One.page:11:54 references null [Ignite] probable unresolved text',
    ]);
    // A component of Aura's own namespace, as `lightning:button`, gives nothing, and `my$Lightning` is no call.
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:12:9 `$Lightning.createComponent` is given "compName", which names no component in a form that is known here.',
      'NAME_NOT_READ One.page:12:56 `$Lightning.use` is given ""kiln:Wick_App"", which names an application of a namespace that is not known here.',
      'NAME_NOT_READ One.page:13:9 `$Lightning.use` is given ""c:" + app", which names no application in a form that is known here.',
      'NAME_NOT_READ One.page:13:73 `$Lightning.use` is given no argument, so the application it starts is not known.',
      'NAME_NOT_READ Two.page:2:13 the end of the first argument of `$Lightning.use` is not found, so the application it starts is not known.',
      // A namespace other than that of the package is not read, also in a page of a package.
      'NAME_NOT_READ kiln__Beacon.page:3:53 `$Lightning.createComponent` is given ""sconce:glowCard"", which names a component of a namespace that is not known here.',
    ]);
  });

  it('reads a call of Lightning Out of a Visualforce component, in a comment, in a string and past a comment (decision records 0209 and 0210)', () => {
    const source = project();
    source.aura('Lantern_App', { 'Lantern_App.app': '<aura:application extends="ltng:outApp"/>\n' });
    source.aura('glowCard', { 'glowCard.cmp': '<aura:component/>\n' });
    source.component(
      'Glowing',
      [
        '<apex:component>',
        '    <script>',
        '        // $Lightning.use("c:Lantern_App", go);',
        '        var later = \'$Lightning.createComponent("c:glowCard", {}, here)\';',
        '        $Lightning.use(',
        "            // the app's name",
        '            "c:Lantern_App", /* when it is ready */ go);',
        "        $Lightning.use(ns /* built */ + ':Lantern_App', go);",
        '        $Lightning.use(`c:Lantern_App`, go); $Lightning.use("c:Lantern\\u005fApp", go);',
        '        $Lightning.use(x + \'{!ns}:Lantern_App\', go); $$Lightning.use("c:Lantern_App", go);',
        '        $Lightning.createComponent(',
        '            "c:" +',
        '            name, {}, here);',
        '        $Lightning.use("c:Lantern__App", go); $Lightning.use("c:Lantern_App"]);',
        '    </script>',
        '</apex:component>',
        '',
      ].join('\n'),
    );
    // A component of a package names an application of its package by the namespace of the package, in any case.
    source.component(
      'kiln__Glowing',
      '<apex:component>\n    <script>$Lightning.use("KILN:Lantern_App", go);</script>\n</apex:component>\n',
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis, isComponent);
    // A call in a comment or in a string is read, and a comment in an argument is no part of it.
    expect(said(analysis, isComponent)).toEqual([
      'Glowing.component:3:30 references AuraDefinitionBundle:lantern_app [Lantern_App] confirmed resolved text',
      'Glowing.component:4:52 references AuraDefinitionBundle:glowcard [glowCard] confirmed resolved text',
      'Glowing.component:7:16 references AuraDefinitionBundle:lantern_app [Lantern_App] confirmed resolved text',
      'Glowing.component:8:43 references AuraDefinitionBundle:lantern_app [Lantern_App] probable resolved text',
      'kiln__Glowing.component:2:34 references AuraDefinitionBundle:kiln__lantern_app [Lantern_App] confirmed external text',
    ]);
    // A template string, an escape, a built namespace before another part, a name of another form and a bracket the
    // argument did not open are not read, and `$$Lightning` is no call. A warning shows the first line of the argument.
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ Glowing.component:9:9 `$Lightning.use` is given "`c:Lantern_App`", which names no application in a form that is known here.',
      'NAME_NOT_READ Glowing.component:9:46 `$Lightning.use` is given ""c:Lantern\\u005fApp"", which names no application in a form that is known here.',
      'NAME_NOT_READ Glowing.component:10:9 `$Lightning.use` is given "x + \'{!ns}:Lantern_App\'", which names no application in a form that is known here.',
      'NAME_NOT_READ Glowing.component:11:9 `$Lightning.createComponent` is given ""c:" +", which names no component in a form that is known here.',
      'NAME_NOT_READ Glowing.component:14:9 `$Lightning.use` is given ""c:Lantern__App"", which names no application in a form that is known here.',
      'NAME_NOT_READ Glowing.component:14:47 the end of the first argument of `$Lightning.use` is not found, so the application it starts is not known.',
    ]);
  });

  it('reads an expression in an expression as a part of it (decision record 0208)', () => {
    const source = project();
    source.labels('Lantern_Hint');
    source.page('Taper', '<apex:page/>\n');
    source.page(
      'One',
      [
        '<apex:page controller="Ctrl">',
        '    <apex:outputText value="{!IF({!Lamp} != null, {!Lamp}, $Label.Lantern_Hint)}"/>',
        "    {!IF({!$Page.Taper} != null, {!$Resource.Candle}, '{!$Page.Wick}')} {!$Page.Taper}",
        '    {!IF({!Lamp}, {a}, $Page.Wick)} {!$Page.Taper}',
        '</apex:page>',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    // An expression in a string of an expression names nothing, and a brace that opens no expression ends the
    // expression around it, which is not read: the next one is looked for after its start.
    expect(said(analysis)).toEqual([
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:3:46 references null [Candle] confirmed unresolved merge-field',
      'One.page:3:18 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:3:81 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:4:45 references ApexPage:taper [Taper] confirmed resolved merge-field',
      'One.page:2:67 references CustomLabel:lantern_hint [Lantern_Hint] confirmed resolved merge-field',
    ]);
    expect(warned(analysis)).toEqual([
      'MERGE_FIELD_NOT_CLOSED One.page:4:5 the expression "{!IF({!Lamp}, {a}, $Page.Wick)} {!$Page.Taper}" is not closed. Nothing is read of it.',
    ]);
  });

  it('warns about a page that does not start with apex:page, and reads nothing of it', () => {
    const source = project();
    source.page(
      'One',
      '<div controller="Ctrl" extensions="Ext">\n    <apex:page controller="Ctrl" standardController="Invoice__c"/>\n</div>\n',
    );
    source.page('Two', '');
    source.page('Three', '\n  <!-- nothing -->\n');
    // A page without its file of markup is not read.
    source.page('Four', null);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:1:2 the first element of the page is "div" and not "apex:page", so the controllers it names are not known. Nothing is read of it.',
      'NAME_NOT_READ Three.page:1:1 the page holds no element, so the controllers it names are not known. Nothing is read of it.',
      'NAME_NOT_READ Two.page:1:1 the page holds no element, so the controllers it names are not known. Nothing is read of it.',
    ]);
    expect(analysis.components.find((one) => one.key === key('ApexPage', 'Four'))).toMatchObject({
      attrs: null,
      references: [],
    });
    // The three pages with a file were read, and none of the files counts as not read.
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 3, failedFiles: 0 });
  });

  it('reads nothing of a page whose file holds only (hidden), and says so', () => {
    const source = project();
    source.page('One', '(hidden)\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([]);
    expect(codes(analysis.issues)).toEqual(['warning CODE_HIDDEN']);
    expect(analysis.issues[0]?.message).toBe(
      'pages/One.page holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Visualforce page is not analysed, so what it refers to is not known.',
    );
    expect(analysis.issues[0]?.severity).toBe('warning');
    expect(analysis.components.find((one) => one.key === key('ApexPage', 'One'))?.attrs).toBeNull();
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 0, failedFiles: 0 });
  });

  it('reads the first start tag of a file whatever follows it, and says where it could not read on', () => {
    const source = project();
    // What is not closed after the first start tag stops the reading of the rest, and nothing of the first start tag.
    source.page('One', '<apex:page controller="Ctrl" extensions="Ext">\n    <!-- open\n</apex:page>\n');
    source.page('Three', '<div/>\n<!-- open\n');
    // The reader stops before the end of the first start tag: its own warning says that nothing was read.
    source.page('Two', '<!-- open\n<apex:page controller="Ctrl"/>\n');
    source.page('Six', '\n  <apex:page controller="Ctrl" extensions="Ext\n');
    source.page('Four', new Uint8Array([0x61, 0xc3, 0x28, 0x0a]));
    const broken = source.page('Five', '<apex:page controller="Ctrl"/>\n');
    source.broken.add(broken);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'One.page:1:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute',
      'One.page:1:42 references ApexClass:ext [Ext] confirmed resolved attribute',
    ]);
    expect(codes(analysis.issues)).toEqual([
      'error FILE_UNREADABLE',
      'error XML_NOT_UTF8',
      'warning FILE_NOT_READ',
      'warning FILE_NOT_READ',
      'warning NAME_NOT_READ',
      'warning FILE_NOT_READ',
    ]);
    expect(warned(analysis).slice(2)).toEqual([
      'FILE_NOT_READ One.page:2:5 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
      'FILE_NOT_READ Six.page:2:3 a tag is not closed, so the file was not read beyond it. What it names after that is not known.',
      'NAME_NOT_READ Three.page:1:2 the first element of the page is "div" and not "apex:page", so the controllers it names are not known. Nothing is read of it.',
      'FILE_NOT_READ Two.page:1:1 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
    ]);
    // A file that cannot be read, and one that is no UTF-8.
    expect(analysis.issues.slice(0, 2).map((one) => one.details?.['path'])).toEqual([
      'pages/Five.page',
      'pages/Four.page',
    ]);
    // Four pages were read, three of them in part, and two files could not be read at all.
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 4, failedFiles: 5 });
    expect(analysis.work[0]?.failedFiles).toBe(0);
  });
});

// The classes of the tests of a component, of other names than those of a page.
function componentProject(): ApexSource {
  const source = new ApexSource();
  source.object('Invoice__c', '<label>Invoice</label>');
  source.apexClass(
    'Keeper',
    'public class Keeper {\n    public class Latch {}\n    public String glow { get; set; }\n}\n',
  );
  source.apexClass('Hinged', 'public class Hinged {\n    public Hinged(Keeper controller) {}\n}\n');
  source.apexClass('pkg__Tender', 'global class Tender {}\n');
  return source;
}

describe('the analysis of a Visualforce component', () => {
  it('refers to its controller and its extensions, as a page does, and to no standard controller', () => {
    const source = componentProject();
    source.component(
      'Lamp',
      '<apex:component controller="Keeper" extensions="Hinged, pkg.Tender" access="global">\n    <apex:attribute name="invoice" type="Id" description="{!Keeper.glow}"/>\n</apex:component>\n',
    );
    // A component has no standard controller, so the attribute names nothing.
    source.component('Wick', '<apex:component standardController="Invoice__c" controller="Keeper.Latch"/>\n');
    // The names are read in any case of letters, and those of a component of a package in its namespace.
    source.component('Taper', '<Apex:Component\n    CONTROLLER=" keeper ">\n</Apex:Component>\n');
    source.component('pkg__Beacon', '<apex:component controller="Tender"/>\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis, isComponent);
    expect(said(analysis, isComponent)).toEqual([
      'Lamp.component:1:29 references ApexClass:keeper [Keeper] confirmed resolved attribute',
      'Lamp.component:1:49 references ApexClass:hinged [Hinged] confirmed resolved attribute',
      'Lamp.component:1:57 references ApexClass:pkg__tender [pkg.Tender] confirmed resolved attribute',
      'pkg__Beacon.component:1:29 references ApexClass:pkg__tender [Tender] confirmed resolved attribute',
      'Taper.component:2:18 references ApexClass:keeper [keeper] confirmed resolved attribute',
      'Wick.component:1:61 references ApexClass:keeper#inner:latch [Keeper.Latch] confirmed resolved attribute',
    ]);
    expect(analysis.issues).toEqual([]);
    // A component that was read has an empty set of attributes, the reader of markup counts it, and the type is one an
    // answer reads in part.
    for (const name of ['Lamp', 'Wick', 'Taper', 'pkg__Beacon']) {
      expect(analysis.components.find((one) => one.key === key('ApexComponent', name))?.attrs).toEqual({});
    }
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 4, failedFiles: 0 });
    expect(analysis.types).not.toContain('ApexComponent');
    expect(analysis.readInPart).toContain('ApexComponent');
  });

  it('refers to the components, the resources, the pages and the labels it names, as a page does', () => {
    const source = componentProject();
    source.component(
      'Lantern',
      [
        '<apex:component controller="Keeper">',
        '    <c:Wick/>',
        '    <apex:image url="{!$Resource.Glimmer}"/> <apex:outputLink value="{!$Page.Taper}"/>',
        '    <apex:outputText value="{!$Label.Lantern_Hint}"/> <apex:include pageName="Taper"/>',
        '</apex:component>',
        '',
      ].join('\n'),
    );
    source.component('Wick', '<apex:component/>\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis, isComponent);
    expect(said(analysis, isComponent)).toEqual([
      'Lantern.component:1:29 references ApexClass:keeper [Keeper] confirmed resolved attribute',
      'Lantern.component:2:8 references ApexComponent:wick [Wick] confirmed resolved tag',
      'Lantern.component:3:34 references null [Glimmer] confirmed unresolved merge-field',
      'Lantern.component:3:78 references null [Taper] confirmed unresolved merge-field',
      'Lantern.component:4:79 references null [Taper] confirmed unresolved attribute',
      'Lantern.component:4:38 references null [Lantern_Hint] confirmed unresolved merge-field',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('warns about a component that does not start with apex:component or names no class, and about one hidden', () => {
    const source = componentProject();
    source.component('Lamp', '<apex:page controller="Keeper"/>\n');
    source.component('Wick', '');
    source.component('Taper', '<apex:component controller="{!keeper}" extensions="Wick Taper"/>\n');
    source.component('Beacon', '(hidden)\n');
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, isComponent)).toEqual([]);
    expect(codes(analysis.issues)).toEqual(['warning CODE_HIDDEN', ...Array<string>(4).fill('warning NAME_NOT_READ')]);
    expect(analysis.issues[0]?.message).toBe(
      'components/Beacon.component holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Visualforce component is not analysed, so what it refers to is not known.',
    );
    expect(warned(analysis).slice(1)).toEqual([
      'NAME_NOT_READ Lamp.component:1:2 the first element of the component is "apex:page" and not "apex:component", so the controllers it names are not known. Nothing is read of it.',
      'NAME_NOT_READ Taper.component:1:29 "{!keeper}" names no Apex class in a form that is known here.',
      'NAME_NOT_READ Taper.component:1:52 "Wick Taper" names no Apex class in a form that is known here.',
      'NAME_NOT_READ Wick.component:1:1 the component holds no element, so the controllers it names are not known. Nothing is read of it.',
    ]);
    expect(analysis.components.find((one) => one.key === key('ApexComponent', 'Beacon'))?.attrs).toBeNull();
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 3, failedFiles: 0 });
  });
});
