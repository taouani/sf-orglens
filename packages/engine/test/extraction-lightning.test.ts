/**
 * What a Lightning web component refers to (decision record 0094): what its JavaScript imports and what its templates
 * hold. The readers of the two languages are held by `extraction-javascript.test.ts` and `extraction-markup.test.ts`.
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

const isBundle = (key: string): boolean => key.startsWith('LightningComponentBundle:');

const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  return `${reference.from} ${file}:${String(line)}:${String(column)}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

/** The references of the components of a source as `line:column kind target [name] tier resolution via`. */
const said = (analysis: SourceAnalysis, from = 'LightningComponentBundle:'): string[] =>
  analysis.components
    .filter((one) => one.key.startsWith(from))
    .flatMap((one) => one.references)
    .map((one) => {
      const method = one.attrs?.['method'];
      return `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} [${one.toNameRaw}] ${one.confidence} ${one.resolution} ${viaOf(one)}${typeof method === 'string' ? ` method ${method}` : ''}`;
    });

/** The issues of an analysis as `CODE path:line:column`. */
const placed = (analysis: SourceAnalysis): string[] =>
  analysis.issues.map((one) => {
    const { path, line, column } = (one.details ?? {}) as { path?: string; line?: number; column?: number };
    return `${one.code} ${String(path)}:${String(line)}:${String(column)}`;
  });

/** The path an issue names, or nothing. */
const pathOf = (issue: SourceAnalysis['issues'][number]): string => {
  const path = issue.details?.['path'];
  return typeof path === 'string' ? path : '';
};

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

describe('the Lightning web components of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.file.includes('/lwc/'));
  let analysis: SourceAnalysis;
  let references: readonly Reference[];

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, { apex: reader });
    references = analysis.components.filter((one) => isBundle(one.key)).flatMap((one) => one.references);
  });

  it('gives every reference of the key of an import, a tag and an attribute, at its place and tier, and no other', () => {
    expect(keyed).toHaveLength(12);
    expect(keyed.filter((one) => one.stretch)).toEqual([]);
    const wanted = keyed.map((one) =>
      `${one.from} ${one.id} ${one.via} ${one.tier}`.replace(` ${one.id} `, ` ${one.id.replace(/ /g, '')} `),
    );
    expect(references.map(idOf).sort()).toEqual(wanted.sort());
    // The JavaScript is read by one reader and the template by the other.
    for (const reference of references) {
      expect(reference.origin).toBe(reference.location?.file.endsWith('.js') ? 'parser:javascript' : 'parser:markup');
    }
  });

  it('reports none of them where the key forbids a reference, and warns about nothing', () => {
    const forbidden = answers.negatives.filter((one) => one.file.includes('/lwc/'));
    expect(forbidden).toHaveLength(2);
    for (const negative of forbidden) {
      const hit = references.filter(
        (one) => one.location?.file === negative.file && one.location.line === negative.line && one.to === negative.not,
      );
      expect(hit.map(idOf), `${negative.file}:${String(negative.line)}`).toEqual([]);
    }
    expect(analysis.issues.filter((one) => one.componentKey !== null && isBundle(one.componentKey))).toEqual([]);
  });

  it('reads both components with each reader, and has the type among those an answer counts as read in part', () => {
    // The two Lightning web components, and the two Aura components of the project (`extraction-aura.test.ts`). The
    // markup of the two Visualforce pages and of the Visualforce component is counted with theirs
    // (`extraction-visualforce.test.ts`).
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 4, failedFiles: 0 },
      { origin: 'parser:markup', components: 7, failedFiles: 0 },
    ]);
    expect(analysis.types).not.toContain('LightningComponentBundle');
    expect(analysis.readInPart).toContain('LightningComponentBundle');
    // A component that was read has an empty set of attributes, also without references (decision record 0100).
    expect(
      analysis.components.find((one) => one.key === key('LightningComponentBundle', 'invoiceBadge')),
    ).toMatchObject({ attrs: {}, references: [] });
  });
});

/** A source with an object, two fields, a lookup to `Account`, a label, a permission and a class of methods. */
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
  const permission = source.file(
    'customPermissions/Approve.customPermission-meta.xml',
    xml('CustomPermission', '<label>Approve</label>'),
  );
  source.listed.push({ type: 'CustomPermission', fullName: 'Approve', files: [permission] });
  source.apexClass(
    'Ctrl',
    [
      'public with sharing class Ctrl {',
      '    @AuraEnabled(cacheable=true)',
      '    public static String one(Id recordId) { return null; }',
      '    public static String two(Id recordId) { return null; }',
      '    @AuraEnabled',
      '    public static String two(String name) { return null; }',
      '    @AuraEnabled',
      '    public static String three(Id recordId) { return null; }',
      '    @AuraEnabled',
      '    public static String three(String name) { return null; }',
      '    public static String four(Id recordId) { return null; }',
      '    public class Inner {',
      '        @AuraEnabled',
      '        public String five() { return null; }',
      '        @AuraEnabled',
      '        public String none() { return null; }',
      '    }',
      '}',
      '',
    ].join('\n'),
  );
  return source;
}

describe('the analysis of a Lightning web component', () => {
  it('calls the Apex method it imports, the one of its name that is @AuraEnabled, or the class without its code', () => {
    const source = project();
    source.bundle('card', {
      'card.js': [
        "import one from '@salesforce/apex/Ctrl.one';",
        "import two from '@salesforce/apex/Ctrl.two';",
        "import three from '@salesforce/apex/Ctrl.three';",
        "import four from '@salesforce/apex/Ctrl.four';",
        "import none from '@salesforce/apex/Ctrl.none';",
        "import five from '@salesforce/apex/Inner.five';",
        "import other from '@salesforce/apex/Missing.method';",
        "import packaged from '@salesforce/apex/ns.Remote.run';",
        "import later from '@salesforce/apexContinuation/Ctrl.one';",
        "import { refreshApex } from '@salesforce/apex';",
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '1:40 calls ApexClass:ctrl#method:one(id) [one] confirmed resolved import',
      // Of two methods of a name, only one is @AuraEnabled, which a component can import.
      '2:40 calls ApexClass:ctrl#method:two(string) [two] confirmed resolved import',
      // Two that are, and nothing tells them apart.
      '3:42 calls ApexClass:ctrl#method:three(id) [three] probable resolved import',
      '3:42 calls ApexClass:ctrl#method:three(string) [three] probable resolved import',
      // A method that is not @AuraEnabled is the only one of its name: it is still the method the module names.
      '4:41 calls ApexClass:ctrl#method:four(id) [four] confirmed resolved import',
      // The class has no method of the name, and an inner class is no class a component imports from.
      '5:41 calls ApexClass:ctrl [none] confirmed resolved import method none',
      '6:42 calls null [five] confirmed unresolved import method five',
      '7:45 calls null [method] confirmed unresolved import method method',
      // A class of a package is external.
      '8:50 calls ApexClass:ns__remote [run] confirmed external import method run',
      '9:54 calls ApexClass:ctrl#method:one(id) [one] confirmed resolved import',
    ]);
    expect(analysis.issues).toEqual([]);
    // Without the reader of Apex, the class is there and its methods are not known.
    expect(said(analyseSource(source.tree, source.listed)).slice(0, 2)).toEqual([
      '1:40 calls ApexClass:ctrl [one] confirmed resolved import method one',
      '2:40 calls ApexClass:ctrl [two] confirmed resolved import method two',
    ]);
  });

  it('refers to the objects, fields, labels, permissions, channels and components it imports, also across relationships', () => {
    const source = project();
    source.bundle('other', { 'other.js': 'export default 1;\n' });
    source.bundle('card', {
      'card.js': [
        "import INVOICE from '@salesforce/schema/Invoice__c';",
        "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';",
        "import TIER from '@salesforce/schema/Invoice__c.Account__r.Tier__c';",
        "import NAME from '@salesforce/schema/Account.Name';",
        "import MISSING from '@salesforce/schema/Invoice__c.Missing__c';",
        "import GREETING from '@salesforce/label/c.Greeting';",
        "import PACKAGED from '@salesforce/label/ns.Hello';",
        "import APPROVE from '@salesforce/customPermission/Approve';",
        "import { helper } from 'c/other';",
        "import { LightningElement, wire } from 'lwc';",
        "import { NavigationMixin } from 'lightning/navigation';",
        "import { local } from './local';",
        "import USER_ID from '@salesforce/user/Id';",
        "import LOGO from '@salesforce/resourceUrl/logo';",
        "import CHANNEL from '@salesforce/messageChannel/Invoices__c';",
        "import LOCALE from '@salesforce/i18n/locale';",
        "import ID from '@salesforce/schema/Invoice__c.Id';",
        "import BASE from '@salesforce/community/basePath';",
        "import ASSET from '@salesforce/contentAssetUrl/logo';",
        "import SITE from '@salesforce/site/Id';",
        "import { getRecord } from 'lightning/uiRecordApi';",
        "import CLIENT from '@salesforce/client/formFactor';",
        "import ALLOWED from '@salesforce/userPermission/ViewSetup';",
        "import { refreshApex } from '@salesforce/apex';",
        "import ICONS from '@salesforce/resourceUrl/ns__icons';",
        "import CHIME from '@salesforce/messageChannel/ns__Chime__c';",
        "import LANTERN from '@salesforce/contentAssetUrl/Lantern';",
        // A message channel of Salesforce gives nothing (decision record 0204), also with a digit or an underscore.
        "import SHUTTER from '@salesforce/messageChannel/lightning__tabClosed';",
        "import RINGER from '@salesforce/messageChannel/lightning__tab2';",
        "import KNELL from '@salesforce/messageChannel/lightning__tab_Closed';",
        // A channel of that name with `__c` is read as any other.
        "import GONG from '@salesforce/messageChannel/lightning__Chime__c';",
        // Modules that Salesforce provides beside its base components (decision record 0256).
        "import BaseChatMessage from 'lightningsnapin/baseChatMessage';",
        "import { CartSummaryAdapter } from 'commerce/cartApi';",
        "import { getContent } from 'experience/cmsDeliveryApi';",
        '',
      ].join('\n'),
      'local.js': "export const local = 1; // import X from '@salesforce/schema/Invoice__c.Status__c';\n",
    });
    const logo = source.file(
      'staticresources/logo.resource-meta.xml',
      xml('StaticResource', '<cacheControl>Private</cacheControl>', '<contentType>image/png</contentType>'),
    );
    source.listed.push({ type: 'StaticResource', fullName: 'logo', files: [logo] });
    const channel = source.file(
      'messageChannels/Invoices.messageChannel-meta.xml',
      xml('LightningMessageChannel', '<isExposed>true</isExposed>', '<masterLabel>Invoices</masterLabel>'),
    );
    source.listed.push({ type: 'LightningMessageChannel', fullName: 'Invoices', files: [channel] });
    const lantern = source.file(
      'contentassets/Lantern.asset-meta.xml',
      xml(
        'ContentAsset',
        '<isVisibleByExternalUsers>false</isVisibleByExternalUsers>',
        '<masterLabel>Lantern</masterLabel>',
      ),
    );
    source.listed.push({ type: 'ContentAsset', fullName: 'Lantern', files: [lantern] });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:41 references CustomObject:invoice__c [Invoice__c] confirmed resolved import',
      '2:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
      // The lookup behind the relationship, and the field at its end.
      '3:49 references CustomField:invoice__c.account__c [Account__r] confirmed resolved import',
      '3:60 references CustomField:account.tier__c [Tier__c] confirmed resolved import',
      '4:46 references CustomField:account.name [Name] confirmed external import',
      '5:52 references null [Missing__c] confirmed unresolved import',
      '6:43 references CustomLabel:greeting [Greeting] confirmed resolved import',
      '7:44 references CustomLabel:ns__hello [Hello] confirmed external import',
      '8:51 references CustomPermission:approve [Approve] confirmed resolved import',
      '9:27 references LightningComponentBundle:other [other] confirmed resolved import',
      // A static resource, by the name its address ends with (decision record 0183).
      '14:43 references StaticResource:logo [logo] confirmed resolved import',
      // A message channel, by its name without the `__c` the import writes after it (decision record 0191).
      '15:49 references LightningMessageChannel:invoices [Invoices__c] confirmed resolved import',
      // The field `Id` is no component, and its import names the object.
      '17:36 references CustomObject:invoice__c [Invoice__c] confirmed resolved import',
      // An asset file, by the name its address ends with, which the snapshot does not hold.
      '19:48 references null [logo] confirmed unresolved import',
      '25:44 references StaticResource:ns__icons [ns__icons] confirmed external import',
      '26:47 references LightningMessageChannel:ns__chime [ns__Chime__c] confirmed external import',
      '27:50 references ContentAsset:lantern [Lantern] confirmed resolved import',
      '31:46 references LightningMessageChannel:lightning__chime [lightning__Chime__c] confirmed external import',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('warns about a module and an import of a form it does not know, and reads on', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': [
        "import moment from 'moment';",
        "import WRONG from '@salesforce/schema/Invoice__c.';",
        "import LABEL from '@salesforce/label/Greeting';",
        "import METHOD from '@salesforce/apex/Ctrl';",
        "import ESCAPED from '@salesforce/schema/Invoice\\u005f_c';",
        "const later = import('c/other');",
        "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';",
        "import FOUR from '@salesforce/apex/a.B.c.d';",
        "import DEEP from '@salesforce/label/c.A.B';",
        "import NONE from '@salesforce/customPermission/';",
        "import DASHED from 'c/my-thing';",
        "import FILE from '@salesforce/resourceUrl/logo/logo.png';",
        "import BARE from '@salesforce/messageChannel/Invoices';",
        "import SUFFIX from '@salesforce/messageChannel/__c';",
        "import PATH from '@salesforce/contentAssetUrl/Lantern/x';",
        "import TABBY from '@salesforce/messageChannel/Lightning__tabClosed';",
        "import HOLLOW from '@salesforce/messageChannel/lightning__';",
        "import VACANT from '@salesforce/messageChannel/lightning__tab__Closed';",
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '7:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
    ]);
    const file = `${folder}/card.js`;
    expect(placed(analysis)).toEqual([
      `NAME_NOT_READ ${file}:6:15`,
      `NAME_NOT_READ ${file}:1:21`,
      `NAME_NOT_READ ${file}:2:20`,
      `NAME_NOT_READ ${file}:3:20`,
      `NAME_NOT_READ ${file}:4:21`,
      `NAME_NOT_READ ${file}:5:22`,
      `NAME_NOT_READ ${file}:8:19`,
      `NAME_NOT_READ ${file}:9:19`,
      `NAME_NOT_READ ${file}:10:19`,
      `NAME_NOT_READ ${file}:11:21`,
      `NAME_NOT_READ ${file}:12:19`,
      `NAME_NOT_READ ${file}:13:19`,
      `NAME_NOT_READ ${file}:14:21`,
      `NAME_NOT_READ ${file}:15:19`,
      `NAME_NOT_READ ${file}:16:20`,
      `NAME_NOT_READ ${file}:17:21`,
      `NAME_NOT_READ ${file}:18:21`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${file}, line 6: a module is imported while the code runs, which is not read, so what it names is not known.`,
      `${file}, line 1: "moment" is no module of Salesforce or of the project that is known here, so nothing is read of its import.`,
      `${file}, line 2: "@salesforce/schema/Invoice__c." names no object or field in a form that is known here.`,
      `${file}, line 3: "@salesforce/label/Greeting" names no label in a form that is known here.`,
      `${file}, line 4: "@salesforce/apex/Ctrl" names no Apex method in a form that is known here.`,
      `${file}, line 5: the name of the module "@salesforce/schema/Invoice\\u005f_c" is written with an escape, and is not read.`,
      `${file}, line 8: "@salesforce/apex/a.B.c.d" names no Apex method in a form that is known here.`,
      `${file}, line 9: "@salesforce/label/c.A.B" names no label in a form that is known here.`,
      `${file}, line 10: "@salesforce/customPermission/" names no custom permission in a form that is known here.`,
      `${file}, line 11: "c/my-thing" names no component in a form that is known here.`,
      `${file}, line 12: "@salesforce/resourceUrl/logo/logo.png" names no static resource in a form that is known here.`,
      `${file}, line 13: "@salesforce/messageChannel/Invoices" names no message channel in a form that is known here.`,
      `${file}, line 14: "@salesforce/messageChannel/__c" names no message channel in a form that is known here.`,
      `${file}, line 15: "@salesforce/contentAssetUrl/Lantern/x" names no asset file in a form that is known here.`,
      `${file}, line 16: "@salesforce/messageChannel/Lightning__tabClosed" names no message channel in a form that is known here.`,
      `${file}, line 17: "@salesforce/messageChannel/lightning__" names no message channel in a form that is known here.`,
      `${file}, line 18: "@salesforce/messageChannel/lightning__tab__Closed" names no message channel in a form that is known here.`,
    ]);
    expect(analysis.issues.every((one) => one.severity === 'warning')).toBe(true);
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('refers to the component whose style sheet a style sheet imports, and warns about a form it does not know (decision record 0194)', () => {
    const source = project();
    // A component that holds only a style sheet, which others import.
    source.bundle('lanternStyles', { 'lanternStyles.css': ':host { --glow: amber; }\n' });
    const folder = source.bundle('card', {
      'card.js': 'export default 1;\n',
      'card.css': [
        "@import 'c/lanternStyles';",
        '@import "c/wickStyles";',
        "@import './cardExtra.css';",
        "/* @import 'c/inComment'; */",
        "@import 'ns/taperStyles';",
        '@import url(c/lanternStyles);',
        "@import 'c/\\6c anternStyles';",
        "@import 'c/my-thing';",
        ':host { display: block; }',
        '',
      ].join('\n'),
      'cardExtra.css': '.shade { color: grey; }\n',
      '__tests__/card.test.css': "@import 'c/inTests';\n",
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:12 references LightningComponentBundle:lanternstyles [lanternStyles] confirmed resolved import',
      // A component the snapshot does not hold.
      '2:12 references null [wickStyles] confirmed unresolved import',
    ]);
    // With the origin of the reader of modules, as an import of a module.
    const card = analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'));
    expect(card?.references.map((one) => one.origin)).toEqual(['parser:javascript', 'parser:javascript']);
    const file = `${folder}/card.css`;
    expect(placed(analysis)).toEqual([
      `NAME_NOT_READ ${file}:6:1`,
      `NAME_NOT_READ ${file}:5:10`,
      `NAME_NOT_READ ${file}:7:10`,
      `NAME_NOT_READ ${file}:8:10`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${file}, line 6: an import names no style sheet by a string, so what it imports is not known.`,
      `${file}, line 5: "ns/taperStyles" is no style sheet of the project that is known here, so nothing is read of its import.`,
      `${file}, line 7: the name of the style sheet "c/\\6c anternStyles" is written with an escape, and is not read.`,
      `${file}, line 8: "c/my-thing" names no component in a form that is known here.`,
    ]);
    // A component of which only a style sheet is read is read, and counts for the reader of modules.
    const styles = analysis.components.find((one) => one.key === key('LightningComponentBundle', 'lanternStyles'));
    expect(styles?.attrs).toEqual({});
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 2, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('refers to the component that a selector of a style sheet names, and warns about a form it does not know (decision record 0225)', () => {
    const source = project();
    source.bundle('lanternShade', { 'lanternShade.js': 'export default 1;\n' });
    const folder = source.bundle('card', {
      'card.js': 'export default 1;\n',
      'card.css': [
        'c-lantern-shade { display: block; }',
        'C-Lantern-Shade::part(shade-body), div > c-wick-trim { color: red; }',
        '@media print { :host(c-card) lightning-button, ns-thing { } }',
        'c-taper--row, c-\\62 eacon, *|c-lantern-shade, :future-thing(c-lantern-shade, ns-thing) { }',
        '.c-lantern-shade { font-family: c-lantern-shade; }',
        // An element of SVG or MathML with a hyphen in its name is that of no component.
        'font-face, Annotation-XML, color-profile, font-face-format, font-face-name, font-face-src, font-face-uri, missing-glyph { }',
        // Only the letters A to Z are folded: the Kelvin sign is no "k".
        'c-wic\u212A { }',
        '',
      ].join('\n'),
      // A scoped style sheet is read too, and one of the tests is not.
      'card.scoped.css': 'c-lantern-shade.wide { }\n',
      '__tests__/card.test.css': 'c-in-tests { }\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:3 references LightningComponentBundle:lanternshade [lantern-shade] confirmed resolved selector',
      // An element is read in lower case, as a tag of a template is.
      '2:3 references LightningComponentBundle:lanternshade [Lantern-Shade] confirmed resolved selector',
      // A component the snapshot does not hold.
      '2:44 references null [wick-trim] confirmed unresolved selector',
      // The component itself, as a tag of its own template would name it.
      '3:24 references LightningComponentBundle:card [card] confirmed resolved selector',
      '1:3 references LightningComponentBundle:lanternshade [lantern-shade] confirmed resolved selector',
    ]);
    // With the origin of the reader of modules, as an import of a style sheet.
    const card = analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'));
    expect(new Set(card?.references.map((one) => one.origin))).toEqual(new Set(['parser:javascript']));
    expect(card?.references.map((one) => one.location?.file)).toEqual([
      `${folder}/card.css`,
      `${folder}/card.css`,
      `${folder}/card.css`,
      `${folder}/card.css`,
      `${folder}/card.scoped.css`,
    ]);
    // The element of a base component gives nothing, and neither does a class or the value of a declaration.
    const file = `${folder}/card.css`;
    expect(placed(analysis)).toEqual([
      `NAME_NOT_READ ${file}:3:48`,
      `NAME_NOT_READ ${file}:4:1`,
      `NAME_NOT_READ ${file}:4:15`,
      `NAME_NOT_READ ${file}:4:30`,
      `NAME_NOT_READ ${file}:4:61`,
      `NAME_NOT_READ ${file}:7:1`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${file}, line 3: the selector "ns-thing" names an element of a namespace that is not known here, so the component it names is not known.`,
      `${file}, line 4: the selector "c-taper--row" names no component in a form that is known here.`,
      `${file}, line 4: the name of an element "c-\\62 eacon" is written with an escape, and is not read.`,
      `${file}, line 4: "c-lantern-shade" stands after the "|" of a namespace of CSS, and is not read as a component.`,
      // An element of another namespace in such brackets is not said: what they hold may be no selector.
      `${file}, line 4: "c-lantern-shade" stands in the brackets of "future-thing", of which it is not known here whether they hold a selector, so it is not read as a component.`,
      `${file}, line 7: the selector "c-wic\u212A" names no component in a form that is known here.`,
    ]);
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 2, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('says once where a style sheet is not closed, and keeps the selectors and the imports before', () => {
    const source = project();
    source.bundle('lanternShade', { 'lanternShade.js': 'export default 1;\n' });
    source.bundle('lanternStyles', { 'lanternStyles.css': ':host { --glow: amber; }\n' });
    const folder = source.bundle('card', {
      'card.js': 'export default 1;\n',
      // The reader of the imports ends at the first rule, and the reader of the selectors stops at the bracket.
      'card.css': "@import 'c/lanternStyles';\nc-lantern-shade { }\nc-wick-trim:not(.open { }\nc-taper-row { }\n",
      // Both readers stop at the string.
      'other.css': "@import 'c/open\n';\nc-lantern-shade { }\n",
      // A bracket that no pseudo-class opens holds what is not known to be a selector.
      'third.css': ':not((c-lantern-shade)) { }\n',
      // A rule switched off with `//` is none a browser takes, and neither is one with a bracket of its own.
      'fourth.css': '// c-lantern-shade, ns-thing { display: none }\n(c-wick-trim) { }\nc-lantern-shade { }\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:12 references LightningComponentBundle:lanternstyles [lanternStyles] confirmed resolved import',
      '2:3 references LightningComponentBundle:lanternshade [lantern-shade] confirmed resolved selector',
      '3:3 references LightningComponentBundle:lanternshade [lantern-shade] confirmed resolved selector',
    ]);
    expect(placed(analysis)).toEqual([
      `FILE_NOT_READ ${folder}/card.css:3:16`,
      `NAME_NOT_READ ${folder}/fourth.css:1:4`,
      `NAME_NOT_READ ${folder}/fourth.css:2:2`,
      `FILE_NOT_READ ${folder}/other.css:1:9`,
      `NAME_NOT_READ ${folder}/third.css:1:7`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${folder}/card.css, line 3: a bracket is not closed, so the file was not read beyond it. What it names after that is not known.`,
      // An element of another namespace in such a selector is not said.
      `${folder}/fourth.css, line 1: "c-lantern-shade" stands in a selector that holds "/" where no selector of CSS does, so it is not read as a component.`,
      `${folder}/fourth.css, line 2: "c-wick-trim" stands in a selector that holds "(" where no selector of CSS does, so it is not read as a component.`,
      `${folder}/other.css, line 1: a string is not closed, so the file was not read beyond it. What it names after that is not known.`,
      `${folder}/third.css, line 1: "c-lantern-shade" stands in brackets, of which it is not known here whether they hold a selector, so it is not read as a component.`,
    ]);
    // A style sheet that is not read to its end counts as a file the reader of modules could not read.
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 3, failedFiles: 2 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('says of the element of a component in a rule that no browser takes why it is not read', () => {
    const source = project();
    source.bundle('sootMark', { 'sootMark.js': 'export default 1;\n' });
    const folder = source.bundle('card', {
      'card.js': 'export default 1;\n',
      'card.css': [
        // A rule switched off, with a rule in its block. An element of another namespace is not said.
        '// C-Lantern-Shade { c-wick-trim { } ns-thing { } }',
        'c-taper-row "open" { }',
        'c-beacon-lamp \u0001 { }',
        // A name with an escape in such a selector is no element of a component that is known.
        '$ \\63-ember { }',
        '*|C-GLOW-PANEL { }',
        // A `;` after a block is of the selector after it.
        'c-soot-mark { };',
        'c-flint-box { }',
        '.p { --> c-candle-rack { } }',
        '/* .lamp */ { c-torch-grip { } }',
        "c-wax-seal 'open' { }",
        '',
      ].join('\n'),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '6:3 references LightningComponentBundle:sootmark [soot-mark] confirmed resolved selector',
    ]);
    const file = `${folder}/card.css`;
    expect(placed(analysis)).toEqual([
      `NAME_NOT_READ ${file}:1:4`,
      `NAME_NOT_READ ${file}:1:22`,
      `NAME_NOT_READ ${file}:2:1`,
      `NAME_NOT_READ ${file}:3:1`,
      `NAME_NOT_READ ${file}:5:3`,
      `NAME_NOT_READ ${file}:7:1`,
      `NAME_NOT_READ ${file}:8:10`,
      `NAME_NOT_READ ${file}:9:15`,
      `NAME_NOT_READ ${file}:10:1`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${file}, line 1: "C-Lantern-Shade" stands in a selector that holds "/" where no selector of CSS does, so it is not read as a component.`,
      `${file}, line 1: "c-wick-trim" stands in the block of a rule whose selector holds "/" where no selector of CSS does, so it is not read as a component.`,
      `${file}, line 2: "c-taper-row" stands in a selector that holds a string where no selector of CSS does, so it is not read as a component.`,
      `${file}, line 3: "c-beacon-lamp" stands in a selector that holds the character U+0001 where no selector of CSS does, so it is not read as a component.`,
      `${file}, line 5: "C-GLOW-PANEL" stands after the "|" of a namespace of CSS, and is not read as a component.`,
      `${file}, line 7: "c-flint-box" stands in a selector that holds ";" where no selector of CSS does, so it is not read as a component.`,
      `${file}, line 8: "c-candle-rack" stands in a selector that holds "-->" where no selector of CSS does, so it is not read as a component.`,
      `${file}, line 9: "c-torch-grip" stands in a block that has no selector, so it is not read as a component.`,
      `${file}, line 10: "c-wax-seal" stands in a selector that holds a string where no selector of CSS does, so it is not read as a component.`,
    ]);
  });

  it('counts a style sheet it cannot read to the end for the reader of modules, and keeps what it read before', () => {
    const source = project();
    source.bundle('lanternStyles', { 'lanternStyles.css': ':host { --glow: amber; }\n' });
    const folder = source.bundle('card', {
      'card.css': "@import 'c/lanternStyles';\n/* not closed\n@import 'c/wickStyles';\n",
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:12 references LightningComponentBundle:lanternstyles [lanternStyles] confirmed resolved import',
    ]);
    expect(placed(analysis)).toEqual([`FILE_NOT_READ ${folder}/card.css:2:1`]);
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 2, failedFiles: 1 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('reads a scoped style sheet, and refuses a style sheet that is not UTF-8 as it refuses a module', () => {
    const source = project();
    source.bundle('lanternStyles', { 'lanternStyles.css': ':host { --glow: amber; }\n' });
    const folder = source.bundle('card', {
      'card.js': 'export default 1;\n',
      'card.scoped.css': "@import 'c/lanternStyles';\n",
      'other.css': new Uint8Array([0x61, 0xc3, 0x28, 0x0a]),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:12 references LightningComponentBundle:lanternstyles [lanternStyles] confirmed resolved import',
    ]);
    expect(codes(analysis.issues)).toEqual(['error XML_NOT_UTF8']);
    expect(analysis.issues.map(pathOf)).toEqual([`${folder}/other.css`]);
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 2, failedFiles: 1 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('keeps what a style sheet imports and names, and does not take the component as read, where its JavaScript holds (hidden)', () => {
    const source = project();
    source.bundle('lanternStyles', { 'lanternStyles.css': ':host { --glow: amber; }\n' });
    const folder = source.bundle('card', {
      'card.js': '(hidden)',
      'card.css': "@import 'c/lanternStyles';\nc-lantern-styles { }\n",
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '1:12 references LightningComponentBundle:lanternstyles [lanternStyles] confirmed resolved import',
      '2:3 references LightningComponentBundle:lanternstyles [lantern-styles] confirmed resolved selector',
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${folder}/card.js holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Lightning web component is not analysed: only the data sources of its file of metadata and the imports and the selectors of its style sheets are read, so what it refers to is known only in part.`,
    ]);
    // The cross-check does not compare its rows, and the coverage counts only the component of the style sheet it
    // imports.
    expect(analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'))?.attrs).toBeNull();
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('takes a component of style sheets as read where only its file of metadata holds (hidden), as one of modules', () => {
    const source = project();
    source.bundle('lanternStyles', {
      'lanternStyles.css': "@import 'c/wickStyles';\n",
      'lanternStyles.js-meta.xml': '(hidden)',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual(['1:12 references null [wickStyles] confirmed unresolved import']);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code}`)).toEqual(['warning CODE_HIDDEN']);
    expect(
      analysis.components.find((one) => one.key === key('LightningComponentBundle', 'lanternStyles'))?.attrs,
    ).toEqual({});
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('refers to the Apex class that gives the values of a property and to the objects of a target', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': 'export default 1;\n',
      'card.js-meta.xml': xml(
        'LightningComponentBundle',
        '<isExposed>true</isExposed>',
        '<targets>',
        '    <target>lightning__RecordPage</target>',
        '</targets>',
        '<targetConfigs>',
        '    <targetConfig targets="lightning__RecordPage">',
        '        <objects><object>Invoice__c</object></objects>',
        '        <property name="one" type="String" datasource="apex://Ctrl" />',
        '        <property name="size" type="String" datasource="Small,Large" />',
        '        <property name="other" type="String" datasource=" apex://Missing " />',
        '        <property name="odd" type="String" datasource="apex://a.b" />',
        '        <property name="empty" type="String" datasource="apex://" />',
        '        <property name="plain" type="String" />',
        '    </targetConfig>',
        '    <targetConfig targets="lightning__RecordAction">',
        '        <objects>',
        '            <object> Account </object>',
        '            <object>Missing__c</object>',
        '            <object>a.b</object>',
        '            <object />',
        '        </objects>',
        '    </targetConfig>',
        '</targetConfigs>',
      ),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    // The objects of the targets and the data sources are read (decision records 0183 and 0191).
    expect(said(analysis)).toEqual([
      '9:30 references CustomObject:invoice__c [Invoice__c] confirmed resolved target',
      '10:67 references ApexClass:ctrl [Ctrl] confirmed resolved datasource',
      '12:70 references null [Missing] confirmed unresolved datasource',
      '19:26 references CustomObject:account [Account] confirmed external target',
      '20:25 references null [Missing__c] confirmed unresolved target',
    ]);
    const file = `${folder}/card.js-meta.xml`;
    expect(placed(analysis)).toEqual([
      `NAME_NOT_READ ${file}:13:67`,
      `NAME_NOT_READ ${file}:14:69`,
      `NAME_NOT_READ ${file}:21:25`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${file}, line 13: the data source "apex://a.b" names no Apex class in a form that is known here.`,
      `${file}, line 14: the data source "apex://" names no Apex class in a form that is known here.`,
      `${file}, line 21: the object "a.b" of a target is not built like a name, and is not read.`,
    ]);
    const card = analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'));
    expect(card?.references.map((one) => one.origin)).toEqual(Array.from({ length: 5 }, () => 'parser:xml'));
    // The bundle counts for its JavaScript, as before, and not for the file of metadata.
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('reads the JavaScript of a bundle whose file of metadata is no XML, which is an error', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';\n",
      'card.js-meta.xml': '<LightningComponentBundle>\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '1:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
    ]);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${pathOf(one)}`)).toEqual([
      `error XML_MALFORMED ${folder}/card.js-meta.xml`,
    ]);
    expect(analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'))?.attrs).toEqual({});
    // The file counts among the files of XML that failed (decision record 0183).
    expect(analysis.work.find((one) => one.origin === 'parser:xml')?.failedFiles).toBe(1);
  });

  it('reads no file that holds only (hidden), and says once that the component is not analysed', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': '(hidden)',
      'card.html': '(hidden)\n',
      'card.css': '(hidden)',
      'card.js-meta.xml': '(hidden)',
      '__tests__/card.test.js': '(hidden)',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([]);
    // The style sheet is read for its imports (decision record 0194), so it is counted. The file of the tests is not
    // read in any case, so it is not.
    expect(analysis.issues.map((one) => `${one.severity} ${one.code}`)).toEqual(['warning CODE_HIDDEN']);
    const [issue] = analysis.issues;
    expect(issue?.componentKey).toBe(key('LightningComponentBundle', 'card'));
    expect(issue?.details).toEqual({
      path: `${folder}/card.css`,
      count: 4,
      paths: [`${folder}/card.css`, `${folder}/card.html`, `${folder}/card.js`, `${folder}/card.js-meta.xml`],
    });
    expect(issue?.message).toBe(
      `${folder}/card.css and 3 files more hold "(hidden)" in the place of their texts, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Lightning web component is not analysed, so what it refers to is not known.`,
    );
    // The component keeps its row, and has no attributes: the cross-check does not compare its rows.
    const card = analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'));
    expect(card?.definition).not.toBeNull();
    expect(card?.attrs).toBeNull();
    // No file failed, and the component is not counted as read.
    expect(analysis.work.find((one) => one.origin === 'parser:xml')?.failedFiles).toBe(0);
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 0, failedFiles: 0 },
      { origin: 'parser:markup', components: 0, failedFiles: 0 },
    ]);
  });

  it('reads the JavaScript of a bundle whose file of metadata alone holds (hidden), and says so', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';\n",
      // After a byte order mark, with white space around it, as a file can be written.
      'card.js-meta.xml': '\uFEFF (hidden)\r\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '1:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
    ]);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${pathOf(one)}`)).toEqual([
      `warning CODE_HIDDEN ${folder}/card.js-meta.xml`,
    ]);
    expect(analysis.issues[0]?.message).toBe(
      `${folder}/card.js-meta.xml holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. What it names is not known, so what the Lightning web component refers to is known only in part.`,
    );
    expect(analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'))?.attrs).toEqual({});
    expect(analysis.work.find((one) => one.origin === 'parser:xml')?.failedFiles).toBe(0);
  });

  it('keeps the data sources of a file of metadata it reads where every other file holds (hidden)', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': '(hidden)',
      'card.js-meta.xml': xml(
        'LightningComponentBundle',
        '<targetConfigs>',
        '    <targetConfig targets="lightning__RecordPage">',
        '        <property name="one" type="String" datasource="apex://Ctrl" />',
        '    </targetConfig>',
        '</targetConfigs>',
      ),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual(['5:67 references ApexClass:ctrl [Ctrl] confirmed resolved datasource']);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${folder}/card.js holds "(hidden)" in the place of its text, as Salesforce hands out a file of a component of a managed package whose content it does not show. The Lightning web component is not analysed: only the data sources of its file of metadata are read, so what it refers to is known only in part.`,
    ]);
    // The file of metadata alone does not make the component analysed, as before (decision record 0183).
    expect(analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'))?.attrs).toBeNull();
  });

  it('counts every file that holds (hidden) and names the first 50, as an issue about several files does', () => {
    const source = project();
    const files: Record<string, string> = {};
    for (let index = 0; index < 51; index += 1) files[`part${String(index).padStart(2, '0')}.js`] = '(hidden)';
    const folder = source.bundle('card', files);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    const [issue] = analysis.issues;
    expect(analysis.issues).toHaveLength(1);
    expect(issue?.details?.['path']).toBe(`${folder}/part00.js`);
    expect(issue?.details?.['count']).toBe(51);
    const paths = issue?.details?.['paths'];
    expect(Array.isArray(paths) ? paths.length : null).toBe(50);
    expect(Array.isArray(paths) ? paths[49] : null).toBe(`${folder}/part49.js`);
    expect(issue?.message.startsWith(`${folder}/part00.js and 50 files more hold "(hidden)"`)).toBe(true);
  });

  it('reads a file that holds more than (hidden) as before', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': '(hidden);\n',
      'card.js-meta.xml': '(hidden) <LightningComponentBundle/>\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${pathOf(one)}`)).toEqual([
      `error XML_MALFORMED ${folder}/card.js-meta.xml`,
    ]);
    expect(analysis.components.find((one) => one.key === key('LightningComponentBundle', 'card'))?.attrs).toEqual({});
  });

  it('reads no data source of a file of metadata whose root element is of another type, which is an error', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';\n",
      'card.js-meta.xml': xml(
        'AuraDefinitionBundle',
        '<targetConfigs>',
        '    <targetConfig targets="lightning__RecordPage">',
        '        <property name="one" type="String" datasource="apex://Ctrl" />',
        '    </targetConfig>',
        '</targetConfigs>',
      ),
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '1:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
    ]);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${pathOf(one)}`)).toEqual([
      `error METADATA_UNEXPECTED ${folder}/card.js-meta.xml`,
    ]);
  });

  it('refers to the components its templates hold and to the objects and fields that base components name', () => {
    const source = project();
    source.bundle('invoiceBadge', { 'invoiceBadge.html': '<template></template>\n' });
    const folder = source.bundle('card', {
      'card.html': [
        '<template>',
        '    <lightning-record-edit-form object-api-name="Invoice__c">',
        '        <lightning-input-field field-name="Amount__c"></lightning-input-field>',
        '        <lightning-input-field object-api-name="Account" field-name="Status__c"></lightning-input-field>',
        '        <div><lightning-output-field field-name="Account__r.Tier__c"></lightning-output-field></div>',
        '        <c-invoice-badge status={status}></c-invoice-badge>',
        '        <lightning-input label="Amount__c" field-name="Status__c"></lightning-input>',
        '    </lightning-record-edit-form>',
        '    <lightning-record-view-form object-api-name={objectApiName}>',
        '        <lightning-output-field field-name="Status__c"></lightning-output-field>',
        '        <lightning-output-field field-name={field}></lightning-output-field>',
        '    </lightning-record-view-form>',
        '    <lightning-record-form object-api-name="Account" fields={fields}></lightning-record-form>',
        '    <lightning-output-field field-name="Status__c"></lightning-output-field>',
        '    <!-- <c-in-comment></c-in-comment> -->',
        '    <c-missing></c-missing>',
        '    <ns-thing></ns-thing>',
        '    <p>{invoice.Status__c}</p>',
        '    <C-Invoice-Badge></C-Invoice-Badge>',
        '    <lightning-record-view-form object-api-name="Invoice c"></lightning-record-view-form>',
        '</template>',
        '',
      ].join('\n'),
      'card.css': '.c-not-read, #c-not-read { color: red; }\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis, 'LightningComponentBundle:card')).toEqual([
      '2:50 references CustomObject:invoice__c [Invoice__c] probable resolved attribute',
      '3:44 references CustomField:invoice__c.amount__c [Amount__c] probable resolved attribute',
      // A field is of the object of the element around it, not of one its own element names.
      '4:49 references CustomObject:account [Account] probable external attribute',
      '4:70 references CustomField:invoice__c.status__c [Status__c] probable resolved attribute',
      // The form around an element is the one that holds it, however deep.
      '5:50 references CustomField:invoice__c.account__c [Account__r] probable resolved attribute',
      '5:61 references CustomField:account.tier__c [Tier__c] probable resolved attribute',
      '6:12 references LightningComponentBundle:invoicebadge [invoice-badge] confirmed resolved tag',
      // A tag is a component by its name in camel case, whether the snapshot holds it or not.
      '13:45 references CustomObject:account [Account] probable external attribute',
      '16:8 references null [missing] confirmed unresolved tag',
      // A tag is read in lower case.
      '19:8 references LightningComponentBundle:invoicebadge [Invoice-Badge] confirmed resolved tag',
    ]);
    // A field of a form whose object is in braces, and of no form, is of no known object. A base component that is
    // no field, an expression and the content of a comment give nothing.
    const file = `${folder}/card.html`;
    expect(placed(analysis)).toEqual([
      `NAME_NOT_READ ${file}:17:6`,
      `NAME_NOT_READ ${file}:20:50`,
      `PATH_NOT_FOLLOWED ${file}:10:45`,
      `PATH_NOT_FOLLOWED ${file}:14:41`,
    ]);
    expect(analysis.issues.map((one) => one.message)).toEqual([
      `${file}, line 17: the tag "ns-thing" is of a namespace that is not known here, so the component it names is not known.`,
      `${file}, line 20: the object "Invoice c" is not built like the name of one.`,
      `${file}, line 10: nothing says which object "Status__c" is a field of, so it was not followed.`,
      `${file}, line 14: nothing says which object "Status__c" is a field of, so it was not followed.`,
    ]);
    // The style sheet of the card is read, with the origin of the reader of modules (decision record 0194), and names
    // nothing: a class and an id are no elements (decision record 0225).
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 0 },
      { origin: 'parser:markup', components: 2, failedFiles: 0 },
    ]);
  });

  it('reads no file of its tests, and counts a file it cannot read to the end or at all for its reader', () => {
    const source = project();
    const folder = source.bundle('card', {
      'card.js': [
        "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';",
        'const pattern = /not closed',
        "import STATUS from '@salesforce/schema/Invoice__c.Status__c';",
        '',
      ].join('\n'),
      'card.html': '<template>\n    <c-card></c-card>\n    <!-- open\n',
      'helper.js': new Uint8Array([0x61, 0xc3, 0x28, 0x0a]),
      'utils.js': 'export const one = 1;\n',
      'other.html': new Uint8Array([0x61, 0xc3, 0x28, 0x0a]),
      '__tests__/card.test.js': "import moment from 'moment';\n",
      '__tests__/data/view.html': '<c-unknown-thing></c-unknown-thing>\n',
    });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      // The files of a bundle are read in the order of their paths.
      '2:8 references LightningComponentBundle:card [card] confirmed resolved tag',
      '1:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
    ]);
    expect(codes(analysis.issues)).toEqual([
      'error XML_NOT_UTF8',
      'error XML_NOT_UTF8',
      'warning FILE_NOT_READ',
      'warning FILE_NOT_READ',
    ]);
    expect(placed(analysis).slice(2)).toEqual([
      `FILE_NOT_READ ${folder}/card.html:3:5`,
      `FILE_NOT_READ ${folder}/card.js:2:17`,
    ]);
    expect(analysis.issues.slice(2).map((one) => one.message)).toEqual([
      `${folder}/card.html, line 3: a comment is not closed, so the file was not read beyond it. What it names after that is not known.`,
      `${folder}/card.js, line 2: a regular expression is not closed, so the file was not read beyond it. What it names after that is not known.`,
    ]);
    expect(analysis.issues.slice(0, 2).map((one) => one.details?.['path'])).toEqual([
      `${folder}/helper.js`,
      `${folder}/other.html`,
    ]);
    // The component is read, and each file that was not read to its end counts for the reader of its language.
    expect(analysis.work.slice(4)).toEqual([
      { origin: 'parser:javascript', components: 1, failedFiles: 2 },
      { origin: 'parser:markup', components: 1, failedFiles: 2 },
    ]);
    expect(analysis.work[0]?.failedFiles).toBe(0);
  });

  it('reads a bundle that lies below a folder of tests, which is no folder of its own', () => {
    const source = project();
    const folder = 'test/__tests__/lwc/card';
    const files = [
      source.file(`${folder}/card.js-meta.xml`, xml('LightningComponentBundle', '<isExposed>false</isExposed>')),
      source.file(`${folder}/card.js`, "import AMOUNT from '@salesforce/schema/Invoice__c.Amount__c';\n"),
      source.file(`${folder}/__tests__/card.test.js`, "import moment from 'moment';\n"),
    ];
    source.listed.push({ type: 'LightningComponentBundle', fullName: 'card', files: files.sort() });
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      '1:51 references CustomField:invoice__c.amount__c [Amount__c] confirmed resolved import',
    ]);
    expect(analysis.issues).toEqual([]);
  });
});
