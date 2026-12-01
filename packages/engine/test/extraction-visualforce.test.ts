/**
 * What a Visualforce page refers to (decision record 0096): the classes and the object that its first element names.
 * The reader of markup is held by `extraction-markup.test.ts`.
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
import { ApexSource, codes, key, viaOf } from './helpers/written-source.ts';

const isPage = (key: string): boolean => key.startsWith('ApexPage:');

const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  return `${reference.from} ${file}:${String(line)}:${String(column)}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

/** The references of the pages of a source as `file:line:column kind target [name] tier resolution via`. */
const said = (analysis: SourceAnalysis): string[] =>
  analysis.components
    .filter((one) => isPage(one.key))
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

/** Holds every reference of the pages of a source against its file: at its place stands its name. */
function expectNamesAtTheirPlaces(source: ApexSource, analysis: SourceAnalysis): void {
  for (const component of analysis.components.filter((one) => isPage(one.key))) {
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

  it('counts the pages for the reader of markup, and leaves the type out of those an answer counts as read', () => {
    // Two Lightning web components and the Aura component, and for the markup the two pages.
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 3, failedFiles: 0 },
      { origin: 'parser:markup', components: 5, failedFiles: 0 },
    ]);
    expect(analysis.types).not.toContain('ApexPage');
    expect(analysis.components.find((one) => one.key === key('ApexPage', 'InvoiceList'))?.attrs).toBeNull();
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
    // A class the snapshot does not hold, one of a package it does not hold, and an inner class that is not there.
    source.page('Four', '<apex:page controller="Missing"/>\n');
    source.page('Five', '<apex:page controller="other.Thing"/>\n');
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
      'Six.page:1:24 references null [Ctrl.Missing] confirmed unresolved attribute',
      'Three.page:1:24 references ApexClass:ctrl#inner:inner [Ctrl.Inner] confirmed resolved attribute',
      'Two.page:1:24 references ApexClass:pkg__shared [pkg.Shared] confirmed resolved attribute',
    ]);
    expect(analysis.issues).toEqual([]);
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 7, failedFiles: 0 });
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
      'NAME_NOT_READ Three.page:1:24 "{!controller}" names no Apex class in a form that is known here.',
      'NAME_NOT_READ Three.page:1:59 "Account, Contact" names no object in a form that is known here.',
      'NAME_NOT_READ Two.page:1:24 "Ctrl, Ext" names no Apex class in a form that is known here.',
      'NAME_NOT_READ Two.page:1:56 "Schema.Account" names no object in a form that is known here.',
    ]);
  });

  it('reads the first element and nothing else of a page', () => {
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
    expect(said(analysis)).toEqual(['One.page:3:24 references ApexClass:ctrl [Ctrl] confirmed resolved attribute']);
    expect(analysis.issues).toEqual([]);
  });

  it('warns about a page that does not start with apex:page, and reads nothing of it', () => {
    const source = project();
    source.page(
      'One',
      '<div controller="Ctrl" extensions="Ext">\n    <apex:page controller="Ctrl" standardController="Invoice__c"/>\n</div>\n',
    );
    source.page('Two', '');
    source.page('Three', '\n  <!-- nothing -->\n');
    // A Visualforce component is not read, and neither is a page without its file of markup.
    source.page('Four', null);
    const component = source.file('components/Panel.component', '<apex:component controller="Ctrl"/>\n');
    source.listed.push({
      type: 'ApexComponent',
      fullName: 'Panel',
      files: [component, source.file(`${component}-meta.xml`, '')],
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([]);
    expect(warned(analysis)).toEqual([
      'NAME_NOT_READ One.page:1:2 the first element of the page is "div" and not "apex:page", so the controllers it names are not known. Nothing is read of it.',
      'NAME_NOT_READ Three.page:1:1 the page holds no element, so the controllers it names are not known. Nothing is read of it.',
      'NAME_NOT_READ Two.page:1:1 the page holds no element, so the controllers it names are not known. Nothing is read of it.',
    ]);
    expect(analysis.components.find((one) => one.key === key('ApexComponent', 'Panel'))).toMatchObject({
      attrs: null,
      references: [],
    });
    // The three pages with a file were read, and none of the files counts as not read.
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 3, failedFiles: 0 });
  });

  it('keeps what it read of a file it cannot read to its end, and counts the file for its reader', () => {
    const source = project();
    source.page('One', '<apex:page controller="Ctrl" extensions="Ext">\n    <!-- open\n</apex:page>\n');
    // The reader stops before any element: its own warning says that nothing was read.
    source.page('Two', '<!-- open\n<apex:page controller="Ctrl"/>\n');
    source.page('Three', '<div/>\n<!-- open\n');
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
      'warning NAME_NOT_READ',
      'warning FILE_NOT_READ',
      'warning FILE_NOT_READ',
    ]);
    expect(warned(analysis).slice(2)).toEqual([
      'FILE_NOT_READ One.page:2:5 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
      'NAME_NOT_READ Three.page:1:2 the first element of the page is "div" and not "apex:page", so the controllers it names are not known. Nothing is read of it.',
      'FILE_NOT_READ Three.page:2:1 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
      'FILE_NOT_READ Two.page:1:1 a comment is not closed, so the file was not read beyond it. What it names after that is not known.',
    ]);
    // A file that cannot be read, and one that is no UTF-8.
    expect(analysis.issues.slice(0, 2).map((one) => one.details?.['path'])).toEqual([
      'pages/Five.page',
      'pages/Four.page',
    ]);
    // Three pages were read, in part, and no file of the five was read as a whole.
    expect(analysis.work[5]).toEqual({ origin: 'parser:markup', components: 3, failedFiles: 5 });
    expect(analysis.work[0]?.failedFiles).toBe(0);
  });
});
