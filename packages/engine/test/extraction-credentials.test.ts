/**
 * The named credential of a callout of Apex, and the external credential of a named credential (decision record
 * 0097).
 *
 * The first part runs on the fixture project and is measured with its answer key. The second runs on small classes
 * and files that are written here, for what the fixture does not have.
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
import { ApexSource, HEAD, key, viaOf, XMLNS } from './helpers/written-source.ts';

const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  return `${reference.from} ${file}:${String(line)}:${String(column)}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

/** The references of an analysis that name a credential. */
const credentials = (analysis: SourceAnalysis): Reference[] =>
  analysis.components.flatMap((one) => one.references).filter((one) => viaOf(one) === 'credential');

/** They as `member file:line:column target [name] tier resolution step`, the member without its class. */
const said = (analysis: SourceAnalysis): string[] =>
  credentials(analysis).map((one) => {
    const { file = '', line = 0, column = 0 } = one.location ?? {};
    const from = one.from.includes('#') ? one.from.slice(one.from.indexOf('#') + 1) : one.from;
    const step = one.attrs?.['step'];
    return `${from} ${file.slice(file.lastIndexOf('/') + 1)}:${String(line)}:${String(column)} ${String(one.to)} [${one.toNameRaw}] ${one.confidence} ${one.resolution}${typeof step === 'string' ? ` ${step}` : ''}`;
  });

/** The issues of an analysis as `CODE member file:line:column`, with what the warning ends at. */
const warned = (analysis: SourceAnalysis): string[] =>
  analysis.issues.map((one) => {
    const { path = '', line, column, endsAt } = (one.details ?? {}) as Record<string, string | number | undefined>;
    const from =
      one.componentKey?.includes('#') === true
        ? one.componentKey.slice(one.componentKey.indexOf('#') + 1)
        : one.componentKey;
    const file = String(path);
    return `${one.code} ${String(from)} ${file.slice(file.lastIndexOf('/') + 1)}:${String(line)}:${String(column)}${endsAt === undefined ? '' : ` ends at ${String(endsAt)}`}`;
  });

/**
 * Holds every reference that names a credential, and that one of `steps` found, against its file: at its place
 * stands its name. A name the member or the file writes stands there. A name that is built stands where its first
 * part enters, which is the name where the code writes it in one piece.
 */
function expectNamesAtTheirPlaces(source: ApexSource, analysis: SourceAnalysis, steps = ['written', 'none']): void {
  const stepOf = (one: Reference): string => {
    const step = one.attrs?.['step'];
    return typeof step === 'string' ? step : 'none';
  };
  const written = credentials(analysis).filter((one) => steps.includes(stepOf(one)));
  expect(written.length).toBeGreaterThan(0);
  for (const reference of written) {
    const { file = '', line = 0, column = 0 } = reference.location ?? {};
    const lines = new TextDecoder().decode(source.tree.read(file)).split('\n');
    const at = lines[line - 1]?.slice(column - 1, column - 1 + reference.toNameRaw.length);
    expect(at, `${file}:${String(line)}:${String(column)}`).toBe(reference.toNameRaw);
  }
}

/** A class of the name with these lines as its members. */
const body = (name: string, ...lines: string[]): string =>
  [`public class ${name} {`, ...lines.map((line) => `    ${line}`), '}', ''].join('\n');

/** A method that makes a request and gives it the address `address`, an expression of Apex. */
const calls = (head: string, address: string, before = ''): string =>
  `void ${head} { ${before}HttpRequest r = new HttpRequest(); r.setEndpoint(${address}); }`;

/** The message of the warning about an address. */
const NOT_KNOWN =
  'the address of the request is a text that is not known here, so the named credential it can name was not followed.';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

describe('the callout and the named credential of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.via === 'credential');
  let analysis: SourceAnalysis;

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, { apex: reader });
  });

  it('gives both references of the key, at their places and tiers, and no other', () => {
    expect(keyed.map((one) => `${one.from} ${one.to} ${one.tier}`)).toEqual([
      'ApexClass:invoicecalloutservice#method:send(invoice__c) NamedCredential:billing_gateway probable',
      'NamedCredential:billing_gateway ExternalCredential:billing_gateway_auth confirmed',
    ]);
    expect(keyed.filter((one) => one.stretch)).toEqual([]);
    const wanted = keyed.map((one) =>
      `${one.from} ${one.id} ${one.via} ${one.tier}`.replace(` ${one.id} `, ` ${one.id.replace(/ /g, '')} `),
    );
    expect(credentials(analysis).map(idOf).sort()).toEqual(wanted.sort());
    // The method writes the name, and the file of the named credential is read as XML.
    expect(credentials(analysis).map((one) => [one.origin, one.resolution, one.attrs])).toEqual([
      ['parser:apex', 'resolved', { via: 'credential', step: 'written' }],
      ['parser:xml', 'resolved', { via: 'credential' }],
    ]);
  });

  it('warns about no address, and counts the named credential among the types an answer counts as read', () => {
    expect(warned(analysis).filter((one) => one.endsWith('credential'))).toEqual([]);
    expect(analysis.issues.filter((one) => one.componentKey === key('NamedCredential', 'Billing_Gateway'))).toEqual([]);
    expect(analysis.types).toContain('NamedCredential');
    expect(analysis.types).not.toContain('ExternalCredential');
    const component = (type: string, name: string): SourceAnalysis['components'][number] | undefined =>
      analysis.components.find((one) => one.key === key(type, name));
    expect(component('NamedCredential', 'Billing_Gateway')?.attrs).toEqual({});
    // Nothing of the external credential is read: it is a target.
    expect(component('ExternalCredential', 'Billing_Gateway_Auth')).toMatchObject({ attrs: null, references: [] });
  });

  it('gives the reference of the named credential where the code of the classes is not read, and not that of the method', async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    const without = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components);
    expect(credentials(without).map(idOf)).toEqual([
      'NamedCredential:billing_gateway force-app/main/default/namedCredentials/Billing_Gateway.namedCredential-meta.xml:15:29:references:ExternalCredential:billing_gateway_auth credential confirmed',
    ]);
  });
});

/** A source with a named credential of the org and one of a package. */
function project(): ApexSource {
  const source = new ApexSource();
  source.namedCredential('Billing', '<label>Billing</label>');
  source.namedCredential('ns__Packed', '<label>Packed</label>');
  return source;
}

describe('the address of a request of Apex', () => {
  it('names the named credential after `callout:`, up to the first character that is none of a name', () => {
    const source = project();
    source.apexClass(
      'A',
      body(
        'A',
        "static final String BASE = 'callout:Billing';",
        calls('whole()', "'callout:Billing'"),
        calls('path()', "'callout:Billing/v1/invoices?x=1'"),
        // What follows the name is not known, and the name is taken as whole: a choice of the author.
        calls('joined(String id)', "'callout:Billing' + '/v1/' + id"),
        calls('pieces()', "'call' + 'out:' + 'Bill' + 'ing' + '/x'"),
        calls('constant()', "BASE + '/x'"),
        calls('variable()', 'address', "String address = 'callout:Billing/x'; "),
        // The scheme and the name are read in any case of letters.
        calls('upper()', "'CALLOUT:billing/x'"),
        "void system() { System.HttpRequest r = new System.HttpRequest(); r.setEndpoint('callout:Billing'); }",
        "void chained() { new HttpRequest().setEndpoint('callout:Billing'); }",
        // A named credential the snapshot does not hold, one of a package it holds, and one of a package it does not.
        calls('missing()', "'callout:Missing/x'"),
        calls('packed()', "'callout:ns__Packed/x'"),
        calls('other()', "'callout:other__Thing/x'"),
        // Each address a value can be is read.
        calls('either(Boolean b)', "a + '/x'", "String a = b ? 'callout:Billing' : 'callout:Missing'; "),
        // The name ends within a piece, and what the next piece holds is not of it.
        calls('ended()', "'callout:Billing/' + 'v2'"),
        // An address of another kind on one way does not hide the named credential of the other.
        calls('otherwise(Boolean b)', "b ? 'https://example.com' : 'callout:Billing'"),
        // Each request a method gives an address, and each address it gives one request.
        "void twice() { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:Billing/1'); r.setEndpoint('callout:Missing/2'); }",
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis).sort()).toEqual([
      'method:chained() A.cls:11:61 NamedCredential:billing [Billing] probable resolved written',
      'method:constant() A.cls:7:72 NamedCredential:billing [Billing] probable resolved built',
      'method:either(boolean) A.cls:15:54 NamedCredential:billing [Billing] probable resolved built',
      'method:either(boolean) A.cls:15:74 null [Missing] probable unresolved built',
      'method:ended() A.cls:16:78 NamedCredential:billing [Billing] probable resolved built',
      'method:joined(string) A.cls:5:88 NamedCredential:billing [Billing] probable resolved built',
      'method:missing() A.cls:12:80 null [Missing] probable unresolved written',
      'method:other() A.cls:14:78 NamedCredential:other__thing [other__Thing] probable external written',
      'method:otherwise(boolean) A.cls:17:119 NamedCredential:billing [Billing] probable resolved written',
      'method:packed() A.cls:13:79 NamedCredential:ns__packed [ns__Packed] probable resolved written',
      'method:path() A.cls:4:77 NamedCredential:billing [Billing] probable resolved written',
      'method:pieces() A.cls:6:89 NamedCredential:billing [Billing] probable resolved built',
      'method:system() A.cls:10:93 NamedCredential:billing [Billing] probable resolved written',
      'method:twice() A.cls:18:114 null [Missing] probable unresolved written',
      'method:twice() A.cls:18:78 NamedCredential:billing [Billing] probable resolved written',
      'method:upper() A.cls:9:78 NamedCredential:billing [billing] probable resolved written',
      'method:variable() A.cls:8:49 NamedCredential:billing [Billing] probable resolved written',
      'method:whole() A.cls:3:78 NamedCredential:billing [Billing] probable resolved written',
    ]);
    for (const reference of credentials(analysis)) {
      expect(reference).toMatchObject({ kind: 'references', origin: 'parser:apex', toType: 'NamedCredential' });
    }
    expect(analysis.issues).toEqual([]);
  });

  it('names none where it begins with something else, where no name follows, and where no request is given it', () => {
    const source = project();
    source.apexClass(
      'B',
      body(
        'B',
        calls('https()', "'https://example.com/callout:Billing'"),
        // What follows a beginning that is known and is not `callout:` does not matter.
        calls('httpsJoined(String p)', "'https://example.com/' + p"),
        calls('empty()', "''"),
        calls('bare()', "'callout:'"),
        calls('slash()', "'callout:/x'"),
        calls('digit()', "'callout:1x/y'"),
        calls('space()', "'callout: Billing'"),
        calls('shortText()', "'call'"),
        // A method of another number of arguments, and a value that is no text.
        calls('two()', "'callout:Billing', 'x'"),
        calls('none()', ''),
        calls('nothing()', 'null'),
        calls('number()', '1'),
        // Code that Salesforce refuses: a value of a type that is no text.
        calls('record(Account a)', 'a'),
        calls('count(Integer n)', 'n'),
        // Another method of a request, a value of another type, and a text that no request is given.
        "void header() { HttpRequest r = new HttpRequest(); r.setHeader('callout:Billing', 'callout:Billing'); r.setBody('callout:Billing'); }",
        "void response() { HttpResponse r = new HttpResponse(); r.setEndpoint('callout:Billing'); }",
        "void unknownType(Thing t) { t.setEndpoint('callout:Billing'); }",
        "void text() { String s = 'callout:Billing'; }",
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
  });

  it('warns where the beginning of the address, or the start of the name, is not known', () => {
    const source = project();
    source.apexClass(
      'C',
      body(
        'C',
        calls('name(String name)', "'callout:' + name + '/x'"),
        calls('whole(String address)', 'address'),
        calls('start(String host)', "host + '/callout:Billing'"),
        calls('part(String rest)', "'call' + rest"),
        calls('field(Account a)', 'a.Website'),
        // The text of an address begins with its protocol, which is not `callout:`.
        calls('method()', "Url.getOrgDomainUrl().toExternalForm() + '/x'"),
        calls('stated(URL u)', 'u.toExternalForm()'),
        // A name whose start is known is taken as whole where its end is not: a choice of the author.
        calls('after(String rest)', "'callout:Bill' + rest"),
        // An address that is not known on one way does not hide the named credential of the other.
        calls('unsure(Boolean b, String n)', "b ? n : 'callout:Billing'"),
        // A number, a date and a time can neither be part of `callout:` nor start a name, and a Boolean, `true` or
        // `false`, can start a name only.
        calls('count(Integer n)', "'callout:' + n + '/x'"),
        calls('day(Date d)', "'callout:' + d"),
        calls('flag(Boolean f)', "f + '/x'"),
        calls('scheme(Boolean f)', "'call' + f"),
        calls('named(Boolean f)', "'callout:' + f"),
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      'method:after(string) C.cls:9:89 null [Bill] probable unresolved built',
      'method:unsure(boolean,string) C.cls:10:106 NamedCredential:billing [Billing] probable resolved written',
    ]);
    // Each warning stands where the part that is not known enters the address.
    expect(warned(analysis)).toEqual([
      'PATH_NOT_FOLLOWED method:name(string) C.cls:2:92 ends at credential',
      'PATH_NOT_FOLLOWED method:whole(string) C.cls:3:83 ends at credential',
      'PATH_NOT_FOLLOWED method:start(string) C.cls:4:80 ends at credential',
      'PATH_NOT_FOLLOWED method:part(string) C.cls:5:88 ends at credential',
      'PATH_NOT_FOLLOWED method:field(account) C.cls:6:80 ends at credential',
      'PATH_NOT_FOLLOWED method:unsure(boolean,string) C.cls:10:93 ends at credential',
      'PATH_NOT_FOLLOWED method:named(boolean) C.cls:15:91 ends at credential',
    ]);
    const [first] = analysis.issues;
    expect(first).toMatchObject({
      severity: 'warning',
      message: `classes/C.cls, line 2: ${NOT_KNOWN}`,
      details: { path: 'classes/C.cls', line: 2, column: 92, notFollowed: [], endsAt: 'credential', via: 'text' },
    });
    expect(first?.details).toMatchObject({ origin: 'parser:apex' });
  });

  it('is not known where another class than `URL` gives it by `toExternalForm()` (decision record 0256)', () => {
    const source = project();
    source.apexClass(
      'Spool',
      "public class Spool extends pkg.Reel { public override String toExternalForm() { return 'callout:Billing/x'; } }\n",
    );
    source.apexClass(
      'C',
      body(
        'C',
        calls('reel(pkg.Reel r)', 'r.toExternalForm()'),
        calls('made()', 'pkg.Reels.make().toExternalForm()'),
        calls('own(Spool s)', 's.toExternalForm()'),
        calls('system()', "System.URL.getCurrentRequestUrl().toExternalForm() + '/x'"),
        calls('named(System.Url u)', 'u.toExternalForm()'),
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(warned(analysis).map((one) => one.split(' ')[1])).toEqual(['method:reel(pkg.reel)', 'method:made()']);
    expect(said(analysis)).toEqual([expect.stringContaining('NamedCredential:billing')]);
  });

  it('is read again at each call of a method that is handed it, as every text a method is handed', () => {
    const source = project();
    source.apexClass(
      'D',
      body(
        'D',
        'private static HttpRequest to(String address) { HttpRequest r = new HttpRequest(); r.setEndpoint(address); return r; }',
        "private static HttpRequest named(String name, String path) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:' + name + path); return r; }",
        'public static HttpRequest open(String address) { HttpRequest r = new HttpRequest(); r.setEndpoint(address); return r; }',
        "void one() { to('callout:Billing/a'); }",
        "void two() { named('Billing', '/b'); }",
        "void three() { open('callout:Billing/c'); }",
        // The caller does not know the address either: the warning stands at its call.
        'void four(String x) { to(x); }',
        "void five() { to('https://example.com'); }",
        "void six() { named('Missing', '/b'); }",
        // A path that is `null` leaves the name as it is (decision record 0242).
        "void seven() { named('Billing', null); }",
      ),
    );
    source.apexClass('E', body('E', "void far() { D.open('callout:ns__Packed/d'); }"));
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    // Each name stands in the code of the caller.
    expectNamesAtTheirPlaces(source, analysis, ['built']);
    // The methods that are handed the address say nothing: every call of them is known (decision record 0091).
    expect(said(analysis).sort()).toEqual([
      'method:far() E.cls:2:34 NamedCredential:ns__packed [ns__Packed] probable resolved built',
      'method:one() D.cls:5:30 NamedCredential:billing [Billing] probable resolved built',
      'method:seven() D.cls:11:27 NamedCredential:billing [Billing] probable resolved built',
      'method:six() D.cls:10:25 null [Missing] probable unresolved built',
      'method:three() D.cls:7:34 NamedCredential:billing [Billing] probable resolved built',
      'method:two() D.cls:6:25 NamedCredential:billing [Billing] probable resolved built',
    ]);
    expect(warned(analysis)).toEqual(['PATH_NOT_FOLLOWED method:four(string) D.cls:8:30 ends at credential']);
  });

  it('is read at each call of a method that has the name of a method of a request, which no call of one runs (decision record 0156)', () => {
    const source = project();
    source.apexClass(
      'Wicket',
      body(
        'Wicket',
        'private static HttpResponse send(String address) { HttpRequest r = new HttpRequest(); r.setEndpoint(address); Http h = new Http(); return h.send(r); }',
        "void a() { send('callout:Billing/x'); }",
        'private static HttpResponse post(String address) { HttpRequest r = new HttpRequest(); r.setEndpoint(address); Http h = new Http(); return h.send(r); }',
        "void b() { post('callout:Billing/y'); }",
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expectNamesAtTheirPlaces(source, analysis, ['built']);
    // `h.send(r)` runs a method of `Http`, which no class of the snapshot extends: `send` says nothing of its address,
    // as `post` does not.
    expect(said(analysis).sort()).toEqual([
      'method:a() Wicket.cls:3:30 NamedCredential:billing [Billing] probable resolved built',
      'method:b() Wicket.cls:5:30 NamedCredential:billing [Billing] probable resolved built',
    ]);
    expect(warned(analysis)).toEqual([]);
  });

  it('is reported by the method that writes it, and by a call only where the call gives a character of it', () => {
    const source = project();
    source.namedCredential('BillingMore', '<label>More</label>');
    source.apexClass(
      'H',
      body(
        'H',
        'String token;',
        "private HttpRequest to(String path) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:Billing' + path); return r; }",
        'private HttpRequest based(String base) { HttpRequest r = new HttpRequest(); r.setEndpoint(base + this.token); return r; }',
        "private HttpRequest part(String rest) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:Bill' + rest); return r; }",
        "private HttpRequest scheme(String scheme) { HttpRequest r = new HttpRequest(); r.setEndpoint(scheme + 'Billing/x'); return r; }",
        "private HttpRequest colon(String colon) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout' + colon + 'Billing/x'); return r; }",
        "private HttpRequest pre(String pre) { HttpRequest r = new HttpRequest(); r.setEndpoint(pre + 'callout:Billing/x'); return r; }",
        "static final String NONE = '';",
        // What a call adds behind the name leaves the name the method's: the call says nothing.
        "void one() { to('/x'); }",
        'void two(String x) { to(x); }',
        // A call that gives more characters of a name names another named credential, at its own place.
        "void three() { to('More/x'); }",
        "void four() { part('ing/x'); }",
        "void five() { part('/x'); }",
        // A method that adds a part it does not know itself to the beginning it is handed keeps its warning, whatever
        // a call gives: a choice of the author. A call says what its own text names, or that it does not know it.
        "void six() { based('https://example.com'); }",
        "void seven() { based('callout:'); }",
        "void eight() { based('callout:Billing/'); }",
        'void nine(String x) { based(x); }',
        // A call that gives a character of `callout:` makes the text an address of a named credential: the name is
        // its own, though the method writes it. A call that gives another beginning says nothing.
        "void ten() { scheme('callout:'); }",
        "void eleven() { scheme('https://example.com/'); }",
        "void twelve() { colon(':'); }",
        "void thirteen() { colon('/'); }",
        // A call that gives an empty text before the name, as such or by a constant, makes the address what the method
        // writes: the name is the call's, since the method does not know it.
        "void fourteen() { pre(''); }",
        'void fifteen() { pre(NONE); }',
        "void sixteen() { pre('https://example.com/'); }",
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis).sort()).toEqual([
      'method:eight() H.cls:17:35 NamedCredential:billing [Billing] probable resolved built',
      'method:fifteen() H.cls:24:22 NamedCredential:billing [Billing] probable resolved built',
      'method:four() H.cls:13:19 NamedCredential:billing [Billing] probable resolved built',
      'method:fourteen() H.cls:23:23 NamedCredential:billing [Billing] probable resolved built',
      'method:part(string) H.cls:5:103 null [Bill] probable unresolved built',
      'method:ten() H.cls:19:18 NamedCredential:billing [Billing] probable resolved built',
      'method:three() H.cls:12:20 NamedCredential:billingmore [BillingMore] probable resolved built',
      'method:to(string) H.cls:3:101 NamedCredential:billing [Billing] probable resolved built',
      'method:twelve() H.cls:21:21 NamedCredential:billing [Billing] probable resolved built',
    ]);
    expect(warned(analysis)).toEqual([
      'PATH_NOT_FOLLOWED method:based(string) H.cls:4:95 ends at credential',
      'PATH_NOT_FOLLOWED method:nine(string) H.cls:18:33 ends at credential',
    ]);
  });

  it('is followed through a constant of another class, a method, a format and a record of custom metadata', () => {
    const source = project();
    source.object('Endpoint__mdt', '<label>Endpoint</label>');
    source.field('Endpoint__mdt', 'Address__c', '<type>Text</type>', '<length>255</length>');
    source.metadataRecord('Endpoint', 'Main', { Address__c: 'callout:Billing/held' });
    source.metadataRecord('Endpoint', 'Other', { Address__c: 'https://example.com' });
    source.apexClass(
      'Names',
      body(
        'Names',
        "public static final String GATEWAY = 'Billing';",
        "public static String address() { return 'callout:' + GATEWAY; }",
      ),
    );
    source.apexClass(
      'G',
      body(
        'G',
        'HttpRequest request = new HttpRequest();',
        // The record holds the address: the reference stands at the field that is read.
        calls('held()', "Endpoint__mdt.getInstance('Main').Address__c"),
        // Any record of the type: one holds an address of a named credential, and one an address of another kind.
        calls('held(String n)', 'Endpoint__mdt.getInstance(n).Address__c'),
        "void field() { this.request.setEndpoint('callout:Billing/f'); request.setEndpoint('callout:Billing/g'); }",
        'HttpRequest make() { return new HttpRequest(); }',
        "void made() { make().setEndpoint('callout:Billing/m'); }",
        calls('constant()', "'callout:' + Names.GATEWAY + '/c'"),
        // The text a method gives back stands at the name of the method in the call.
        calls('given()', "Names.address() + '/c'"),
        calls('formatted()', "String.format('callout:{0}/x', new List<String>{ 'Billing' })"),
        "void listed(List<HttpRequest> all) { all[0].setEndpoint('callout:Billing/l'); for (HttpRequest one : all) one.setEndpoint('callout:Billing/o'); }",
        "void cast(Object o) { ((HttpRequest) o).setEndpoint('callout:Billing/k'); }",
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis).sort()).toEqual([
      'method:cast(object) G.cls:12:66 NamedCredential:billing [Billing] probable resolved written',
      'method:constant() G.cls:8:91 NamedCredential:billing [Billing] probable resolved built',
      'method:field() G.cls:5:54 NamedCredential:billing [Billing] probable resolved written',
      'method:field() G.cls:5:96 NamedCredential:billing [Billing] probable resolved written',
      'method:formatted() G.cls:10:123 NamedCredential:billing [Billing] probable resolved built',
      'method:given() G.cls:9:75 NamedCredential:billing [Billing] probable resolved built',
      'method:held() G.cls:3:102 NamedCredential:billing [Billing] probable resolved metadata',
      'method:held(string) G.cls:4:105 NamedCredential:billing [Billing] probable resolved metadata',
      'method:listed(list<httprequest>) G.cls:11:136 NamedCredential:billing [Billing] probable resolved written',
      'method:listed(list<httprequest>) G.cls:11:70 NamedCredential:billing [Billing] probable resolved written',
      'method:made() G.cls:7:47 NamedCredential:billing [Billing] probable resolved written',
    ]);
    expect(warned(analysis).filter((one) => one.endsWith('credential'))).toEqual([]);
    // The names in texts that the coverage counts hold them, by the step that found each (decision record 0093):
    // six that the code writes, with the name of the record `Main`, which is a name in a text too.
    expect(analysis.work.find((one) => one.origin === 'parser:apex')?.texts).toMatchObject({
      written: 7,
      metadata: 2,
      built: 3,
    });
  });

  it('is not read of a class of the snapshot that has the name of the type of the request', () => {
    const source = project();
    source.apexClass('HttpRequest', body('HttpRequest', 'public void setEndpoint(String address) {}'));
    source.apexClass(
      'F',
      body(
        'F',
        "void own() { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:Billing'); }",
        // A type written with `System.` is of Salesforce, whatever the snapshot holds (decision record 0152).
        "void system() { System.HttpRequest r = new System.HttpRequest(); r.setEndpoint('callout:Billing'); }",
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(said(analysis)).toEqual([
      'method:system() F.cls:3:93 NamedCredential:billing [Billing] probable resolved written',
    ]);
    expect(warned(analysis)).toEqual([]);
  });

  it('gives nothing where the code of the classes is not read', () => {
    const source = project();
    source.apexClass('A', body('A', calls('whole()', "'callout:Billing'")));
    expect(said(analyseSource(source.tree, source.listed))).toEqual([]);
  });
});

/** The parameter of a named credential that names an external credential. */
const authentication = (name: string): string[] => [
  '<namedCredentialParameters>',
  `    <externalCredential>${name}</externalCredential>`,
  '    <parameterName>ExternalCredential</parameterName>',
  '    <parameterType>Authentication</parameterType>',
  '</namedCredentialParameters>',
];

describe('the analysis of a named credential', () => {
  /** A source with an external credential. */
  function withExternal(): ApexSource {
    const source = new ApexSource();
    const path = source.file(
      'externalCredentials/Auth.externalCredential-meta.xml',
      `${HEAD}\n<ExternalCredential xmlns="${XMLNS}">\n    <label>Auth</label>\n</ExternalCredential>\n`,
    );
    source.listed.push({ type: 'ExternalCredential', fullName: 'Auth', files: [path] });
    return source;
  }

  it('refers to each external credential its parameters name', () => {
    const source = withExternal();
    source.namedCredential(
      'One',
      '<label>One</label>',
      '<namedCredentialParameters>',
      '    <parameterName>Url</parameterName>',
      '    <parameterType>Url</parameterType>',
      '    <parameterValue>https://example.com</parameterValue>',
      '</namedCredentialParameters>',
      ...authentication('Auth'),
      '<namedCredentialType>SecuredEndpoint</namedCredentialType>',
    );
    // One the snapshot does not hold, one of a package it does not hold, and a name in another case of letters and
    // with spaces around it.
    source.namedCredential(
      'Two',
      ...authentication('Missing'),
      ...authentication('ns__Packed'),
      ...authentication(' AUTH '),
    );
    // A named credential of a package: the file names the external credential as the org does.
    source.namedCredential('ns__Three', ...authentication('Auth'));
    const analysis = source.analyse();
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'NamedCredential:ns__three ns__Three.namedCredential-meta.xml:4:29 ExternalCredential:auth [Auth] confirmed resolved',
      'NamedCredential:one One.namedCredential-meta.xml:10:29 ExternalCredential:auth [Auth] confirmed resolved',
      'NamedCredential:two Two.namedCredential-meta.xml:4:29 null [Missing] confirmed unresolved',
      'NamedCredential:two Two.namedCredential-meta.xml:9:29 ExternalCredential:ns__packed [ns__Packed] confirmed external',
      'NamedCredential:two Two.namedCredential-meta.xml:14:30 ExternalCredential:auth [AUTH] confirmed resolved',
    ]);
    for (const reference of credentials(analysis)) {
      expect(reference).toMatchObject({ kind: 'references', origin: 'parser:xml', toType: 'ExternalCredential' });
      expect(reference.attrs).toEqual({ via: 'credential' });
    }
    expect(analysis.issues).toEqual([]);
    expect(analysis.work[0]).toEqual({ origin: 'parser:xml', components: 3, failedFiles: 0 });
  });

  it('refers to what it signs in or connects with, of the older kind and in the parameters of the newer', () => {
    const source = withExternal();
    source.namedCredential(
      'Legacy',
      '<authProvider>Gateway_Provider</authProvider>',
      '<certificate>Client_Cert</certificate>',
      '<endpoint>https://example.com</endpoint>',
      '<jwtSigningCertificate>Signing_Cert</jwtSigningCertificate>',
      '<label>Legacy</label>',
      '<outboundNetworkConnection>Private_Link</outboundNetworkConnection>',
      '<principalType>NamedUser</principalType>',
      // The Salesforce library declares this element, and the documentation of the Metadata API does not: not read.
      '<privateConnection>Other_Link</privateConnection>',
      '<protocol>Oauth</protocol>',
    );
    // Each element of a parameter that names a component is read, whatever the type of the parameter.
    source.namedCredential(
      'Newer',
      '<namedCredentialParameters>',
      '    <certificate>Client_Cert</certificate>',
      '    <parameterName>ClientCertificate</parameterName>',
      '    <parameterType>ClientCertificate</parameterType>',
      '</namedCredentialParameters>',
      '<namedCredentialParameters>',
      '    <outboundNetworkConnection>Private_Link</outboundNetworkConnection>',
      '    <parameterName>OutboundNetworkConnection</parameterName>',
      '    <parameterType>OutboundNetworkConnection</parameterType>',
      '</namedCredentialParameters>',
      ...authentication('Auth'),
    );
    const analysis = source.analyse();
    expectNamesAtTheirPlaces(source, analysis);
    expect(said(analysis)).toEqual([
      'NamedCredential:legacy Legacy.namedCredential-meta.xml:3:19 null [Gateway_Provider] confirmed unresolved',
      'NamedCredential:legacy Legacy.namedCredential-meta.xml:4:18 null [Client_Cert] confirmed unresolved',
      'NamedCredential:legacy Legacy.namedCredential-meta.xml:6:28 null [Signing_Cert] confirmed unresolved',
      'NamedCredential:legacy Legacy.namedCredential-meta.xml:8:32 null [Private_Link] confirmed unresolved',
      'NamedCredential:newer Newer.namedCredential-meta.xml:4:22 null [Client_Cert] confirmed unresolved',
      'NamedCredential:newer Newer.namedCredential-meta.xml:9:36 null [Private_Link] confirmed unresolved',
      'NamedCredential:newer Newer.namedCredential-meta.xml:14:29 ExternalCredential:auth [Auth] confirmed resolved',
    ]);
    expect(credentials(analysis).map((one) => one.toType)).toEqual([
      'AuthProvider',
      'Certificate',
      'Certificate',
      'OutboundNetworkConnection',
      'Certificate',
      'OutboundNetworkConnection',
      'ExternalCredential',
    ]);
    for (const reference of credentials(analysis)) {
      expect(reference).toMatchObject({ kind: 'references', origin: 'parser:xml' });
      expect(reference.attrs).toEqual({ via: 'credential' });
    }
    expect(analysis.issues).toEqual([]);
  });

  it('refers to nothing where nothing names a component: a named credential of the older kind, and an empty one', () => {
    const source = withExternal();
    source.namedCredential(
      'Legacy',
      '<endpoint>https://example.com/Auth</endpoint>',
      '<label>Legacy</label>',
      '<principalType>NamedUser</principalType>',
      '<protocol>Password</protocol>',
      '<username>Auth</username>',
    );
    source.namedCredential('Empty');
    source.namedCredential(
      'Blank',
      '<namedCredentialParameters>',
      '    <externalCredential></externalCredential>',
      '</namedCredentialParameters>',
    );
    // An element of the name outside a parameter is none.
    source.namedCredential('Outside', '<externalCredential>Auth</externalCredential>');
    const analysis = source.analyse();
    expect(said(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
    expect(analysis.components.map((one) => [one.key, one.attrs])).toEqual([
      ['ExternalCredential:auth', null],
      ['NamedCredential:blank', {}],
      ['NamedCredential:empty', {}],
      ['NamedCredential:legacy', {}],
      ['NamedCredential:outside', {}],
    ]);
  });

  it('warns about a value that is no name, and reports a file that is no XML', () => {
    const source = withExternal();
    source.namedCredential('Odd', ...authentication('not a name'), ...authentication('Auth'));
    const torn = source.file(
      'namedCredentials/Torn.namedCredential-meta.xml',
      `${HEAD}\n<NamedCredential xmlns="${XMLNS}">\n    <namedCredentialParameters>\n`,
    );
    source.listed.push({ type: 'NamedCredential', fullName: 'Torn', files: [torn] });
    const analysis = source.analyse();
    expect(said(analysis)).toEqual([
      'NamedCredential:odd Odd.namedCredential-meta.xml:9:29 ExternalCredential:auth [Auth] confirmed resolved',
    ]);
    expect(
      analysis.issues.map((one) => `${one.severity} ${one.code} ${String(one.componentKey)} ${one.message}`),
    ).toEqual([
      'error XML_MALFORMED null namedCredentials/Torn.namedCredential-meta.xml: The file ends before the element "namedCredentialParameters" is closed.',
      'warning NAME_NOT_READ NamedCredential:odd namedCredentials/Odd.namedCredential-meta.xml, line 4: the element "externalCredential" holds "not a name", which is not read as a name.',
    ]);
    expect(analysis.work[0]).toEqual({ origin: 'parser:xml', components: 1, failedFiles: 1 });
  });
});
