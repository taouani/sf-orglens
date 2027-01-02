/**
 * Holds the analysis of the public codebases to the sample of references of Phase 3 that was read by hand.
 *
 * `docs/research/phase-3/reference-sample.tsv` holds 400 references of Apex, of the Lightning components and
 * Visualforce pages, and of the Apex actions of flows, drawn with a fixed seed from those the analysis reported for
 * the codebases of `fixtures/corpora.toml` at the commits the file pins, at least 25 of each kind, tier and reader
 * (`packages/engine/test/corpora/apex-proof.ts`). Each was read by hand against the source on 1 December 2026, and
 * its verdict is in the file (`docs/research/phase-3/public-codebases.md`). A reference is known by its place, its
 * two ends, its kind, tier, reader and way, and the file also holds its resolution. Its other attributes, such as the
 * operation of a write, are not in the file and are not held.
 *
 * Without the codebases, the test checks the file: its commits are those the manifest pins, its references are
 * numbered, each has a verdict, and each kind, tier and reader in it has its share. For each codebase that was
 * downloaded (`pnpm run corpora:fetch`), it checks that the analysis still reports every reference of the sample that
 * was found right, with its resolution, and none that was found wrong. When all of them were downloaded, it checks that
 * the file is the draw of the seed from what the analysis reports, less the references that later work added, which
 * `ADDED_SINCE_THE_DRAW` lists and which must each be reported, and those of a form that later work added, which
 * `FORMS_SINCE_THE_DRAW` names and of which some must be reported. Where later work added or took away many references,
 * `docs/research/phase-3/since-the-draw.tsv` lists them: an added one must be reported and is held apart from the draw,
 * and one taken away must not be reported, also where it is of the sample, and is put back for the draw. What records
 * from 0257 on added is too much for that: `docs/research/gate/since-the-samples.txt` holds a hash of each. When the
 * analysis moves a reference of the sample, check it by hand again, and change its line in the file and in the note. CI
 * does not download the codebases.
 *
 * Since 13 December 2026 a repository is analysed with the model of the standard objects (decision record 0187). The
 * sample was drawn without it, and the model adds references and moves tiers, which the draw shuffles and takes by: so
 * the draw is held against the analysis without the model, as it was drawn, and what the analysis reports against the
 * analysis with it, by the place, the ends, the kind, the reader and the way of each reference, with the tier that
 * `TIERS_WITH_THE_MODEL` gives it where the model moved it, and the tier of the file otherwise (decision record 0188).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import type { ConfidenceTier } from '../src/core/references.ts';
import {
  analysed,
  AS_DRAWN,
  type Drawn,
  drawnOf,
  drawSample,
  identityOf,
  isAddedSince,
  LEAST,
  missedSince,
  ofPhase3,
  placeOf,
  readSample,
  SIZE,
} from './corpora/apex-proof.ts';

const root = join(import.meta.dirname, '../../..');
const corpora = join(root, '.corpora');
const manifest = parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as {
  corpus: { name: string; commit: string; paths: string[] }[];
};
const text = readFileSync(join(root, 'docs/research/phase-3/reference-sample.tsv'), 'utf8');
const sample = readSample(text);
const downloaded = manifest.corpus.filter((one) => existsSync(join(corpora, one.name)));

const counted = (values: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
};

/**
 * The references that work after the draw added or took away, by the decision record, where they are too many to list
 * here, each read by hand: `docs/research/phase-3/since-the-draw.tsv`.
 */
const SINCE_THE_DRAW: readonly { record: string; change: string; one: Drawn }[] = readFileSync(
  join(root, 'docs/research/phase-3/since-the-draw.tsv'),
  'utf8',
)
  .split('\n')
  .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('record\t'))
  .map((line) => {
    const [record = '', change = '', codebase = '', file = '', at = '', column = '', ...rest] = line.split('\t');
    const [from = '', kind = '', to = '', toType = '', tier = '', origin = '', via = '', resolution = ''] = rest;
    return {
      record,
      change,
      one: {
        codebase,
        file,
        line: Number(at),
        column: Number(column),
        from,
        kind,
        to,
        toType,
        tier,
        origin,
        via,
        resolution,
      },
    };
  });

/** The references of that file that later work took away. */
const TAKEN_AWAY: ReadonlySet<string> = new Set(
  SINCE_THE_DRAW.filter((since) => since.change === 'dropped').map((since) => identityOf(since.one)),
);

/** A reference that work after the draw added, by the decision record that added it, as `identityOf` writes it. */
const added = (record: string, ...identity: readonly (string | number)[]): { record: string; identity: string } => ({
  record,
  identity: identity.join('\t'),
});

/**
 * The references the analysis reports that it did not report when the sample was drawn, each read by hand. The draw
 * is held against what the analysis reports without them: a reference that is added draws another sample otherwise.
 */
const ADDED_SINCE_THE_DRAW: readonly { record: string; identity: string }[] = [
  // DML on the records `getRecords()` of a decision of `stripInaccessible` gives, without a cast, writes the object
  // of the records the call was handed (work package 7 of Phase 4, part D).
  ...(
    [
      [
        'apex-recipes',
        'force-app/main/default/classes/Integration Recipes/AuraEnabledRecipes.cls',
        53,
        13,
        'ApexClass:auraenabledrecipes#method:updateaccountname(id,string)',
        'CustomObject:account',
      ],
      [
        'apex-recipes',
        'force-app/main/default/classes/Security Recipes/StripInaccessibleRecipes.cls',
        79,
        9,
        'ApexClass:stripinaccessiblerecipes#method:stripinaccessiblebeforedml(list<contact>)',
        'CustomObject:contact',
      ],
      [
        'apex-recipes',
        'force-app/main/default/classes/Security Recipes/StripInaccessibleRecipes.cls',
        107,
        9,
        'ApexClass:stripinaccessiblerecipes#method:stripinaccessiblefromuntrusteddata(string)',
        'CustomObject:account',
      ],
      [
        'apex-recipes',
        'force-app/main/default/classes/Shared Code/AccountServiceLayer.cls',
        128,
        13,
        'ApexClass:accountservicelayer#method:safelysave(list<account>)',
        'CustomObject:account',
      ],
      [
        'pmm',
        'force-app/main/default/classes/ServiceDeliveryDomain.cls',
        56,
        9,
        'ApexClass:servicedeliverydomain#method:insertservicedeliveries(list<servicedelivery__c>)',
        'CustomObject:servicedelivery__c',
      ],
      [
        'pmm',
        'force-app/main/default/classes/ServiceDeliveryDomain.cls',
        67,
        9,
        'ApexClass:servicedeliverydomain#method:updateservicedeliveries(list<servicedelivery__c>)',
        'CustomObject:servicedelivery__c',
      ],
      [
        'pmm',
        'force-app/main/default/classes/ServiceDeliveryDomain.cls',
        97,
        60,
        'ApexClass:servicedeliverydomain#method:upsertservicedeliveries(list<servicedelivery__c>,boolean)',
        'CustomObject:servicedelivery__c',
      ],
    ] as const
  ).map(([codebase, file, line, column, from, to]) =>
    added('0130', codebase, file, line, column, from, 'writes', to, 'CustomObject', 'confirmed', 'parser:apex', 'dml'),
  ),
  // The items of a set of texts that a member declares with a value and fills in with `add` and `addAll`, and of a
  // list it fills in, which a query joins, all of NPSP (the gate, record 0180). Each stands where the code writes the
  // name, or at the call of the method that gives the text back (record 0091).
  ...(
    [
      [
        'force-app/main/default/classes/BDI_DataImportService.cls',
        1662,
        26,
        'ApexClass:bdi_dataimportservice#method:matchexistingaccounts()',
        'CustomField:account.name',
      ],
      ...['npe01__paid__c', 'npe01__payment_amount__c', 'npe01__payment_date__c', 'npe01__scheduled_date__c'].map(
        (field) => [
          'force-app/main/default/classes/BDI_Donations.cls',
          718,
          35,
          'ApexClass:bdi_donations#method:trackpayments(list<dataimport__c>)',
          `CustomField:npe01__opppayment__c.${field}`,
        ],
      ),
      ...['opportunity.recordtypeid', 'recordtype.developername'].map((field) => [
        'force-app/main/default/classes/CRLP_Query_SEL_TEST.cls',
        169,
        36,
        'ApexClass:crlp_query_sel_test#method:executequerywithoppfilter()',
        `CustomField:${field}`,
      ]),
      ...(
        [
          [61, 'name'],
          [69, 'skip_weekends__c'],
          [89, 'reschedule_to__c'],
          [109, 'automatically_update_child_task_due_date__c'],
          [156, 'default_assignee__c'],
          [179, 'description__c'],
        ] as const
      ).map(([column, field]) => [
        'force-app/main/default/classes/EP_Task_UTIL.cls',
        125,
        column,
        'ApexClass:ep_task_util#method:initializemaps(set<id>)',
        `CustomField:engagement_plan_template__c.${field}`,
      ]),
    ] as const
  ).map(([file, line, column, from, to]) =>
    added('0180', 'npsp', file, line, column, from, 'reads', to, 'CustomField', 'probable', 'parser:apex', 'text'),
  ),
];

/** Whether a reference is of a Visualforce page or a Visualforce component. */
const isVisualforce = (one: Drawn): boolean =>
  one.from.startsWith('ApexPage:') || one.from.startsWith('ApexComponent:');

/**
 * The forms of references that work after the draw added, by the decision record that added them. Every reference of
 * such a form is new since the draw, and none is drawn: there are too many to list one by one. Each reference of such a
 * form was checked by a script against the text at its place when the form was added here, and `counts` holds how many
 * there are by codebase, type of target, tier and resolution.
 */
const FORMS_SINCE_THE_DRAW: readonly {
  record: string;
  form: string;
  is: (one: Drawn) => boolean;
  counts: Readonly<Record<string, number>>;
}[] = [
  // `Label.Name`, `System.Label.Name`, `Label.ns.Name`, `Page.Name` and the like in Apex: 3,737 references in six of
  // the eight codebases, of which 134 are `probable`, of labels of a namespace no file of the codebase defines.
  {
    record: '0136',
    form: 'a custom label or a Visualforce page that Apex names with the via token',
    is: (one) =>
      one.origin === 'parser:apex' &&
      one.kind === 'references' &&
      one.via === 'token' &&
      (one.toType === 'CustomLabel' || one.toType === 'ApexPage'),
    counts: {
      'eda CustomLabel confirmed resolved': 1245,
      'nebula-logger ApexPage confirmed resolved': 3,
      'npsp ApexPage confirmed resolved': 116,
      'npsp CustomLabel confirmed resolved': 2044,
      'npsp CustomLabel probable external': 134,
      'outbound-funds CustomLabel confirmed resolved': 25,
      'pmm CustomLabel confirmed resolved': 39,
      'volunteers-for-salesforce ApexPage confirmed resolved': 22,
      'volunteers-for-salesforce CustomLabel confirmed resolved': 109,
    },
  },
  // What run 69 of "Live org" showed missing: the static resources that Lightning web components import, the DataWeave
  // resource of a `new` and the sharing reason of a token. The class of the data source of a property is read from XML,
  // which the sample does not draw from.
  {
    record: '0183',
    form: 'a static resource a module imports',
    is: (one) => one.origin === 'parser:javascript' && one.via === 'import' && one.toType === 'StaticResource',
    counts: {
      'apex-recipes StaticResource confirmed resolved': 4,
      'coral-cloud StaticResource confirmed resolved': 1,
      'nebula-logger StaticResource confirmed resolved': 1,
      'npsp StaticResource confirmed resolved': 7,
      'pmm StaticResource confirmed resolved': 5,
    },
  },
  {
    record: '0183',
    form: 'a DataWeave resource or a sharing reason that Apex names',
    is: (one) =>
      one.origin === 'parser:apex' &&
      ((one.via === 'new' && one.toType === 'DataWeaveResource') ||
        (one.via === 'token' && one.toType === 'SharingReason')),
    counts: {
      'apex-recipes DataWeaveResource confirmed resolved': 14,
      'nebula-logger SharingReason confirmed resolved': 3,
    },
  },
  // What the org of work package 5 of the gate showed missing from Aura components: the static resources of an
  // expression and of a string, the class of a data source and the objects of a design, and the labels of comments.
  // NPSP alone holds such forms: two static resources of one expression and one object of a design.
  {
    record: '0195',
    form: 'a static resource, a class of a data source, an object of a design or a label of a comment of Aura',
    is: (one) =>
      (one.origin === 'parser:markup' &&
        ((one.via === 'merge-field' && one.toType === 'StaticResource' && !isVisualforce(one)) ||
          one.via === 'datasource' ||
          one.via === 'target')) ||
      (one.origin === 'parser:javascript' &&
        ((one.via === 'text' && one.toType === 'StaticResource') || one.via === 'comment')),
    counts: {
      'npsp CustomObject confirmed resolved': 1,
      'npsp StaticResource confirmed resolved': 2,
    },
  },
  // The controller of a Visualforce component, which is read from its first element as a page is since the org of work
  // package 5 showed the pairs of an email template through the component it holds. NPSP and Volunteers for Salesforce
  // alone hold components, and none of them names extensions.
  {
    record: '0198',
    form: 'a class that a Visualforce component names as its controller',
    is: (one) =>
      one.origin === 'parser:markup' &&
      one.from.startsWith('ApexComponent:') &&
      one.via === 'attribute' &&
      one.toType === 'ApexClass',
    counts: {
      'npsp ApexClass confirmed resolved': 10,
      'volunteers-for-salesforce ApexClass confirmed resolved': 4,
    },
  },
  // The bundle of the tokens that a style sheet of an Aura component uses, which the org of work package 5 showed
  // missing. NPSP alone holds such a style sheet, which uses the bundle `defaultTokens` of the codebase.
  {
    record: '0199',
    form: 'the bundle of the tokens that a style sheet of an Aura component uses',
    is: (one) => one.origin === 'parser:javascript' && one.via === 'style',
    counts: { 'npsp AuraDefinitionBundle confirmed resolved': 1 },
  },
  // The Visualforce components that a page or a component holds as tags, and the static resources and the pages its
  // expressions name, which the org of work package 5 showed missing. NPSP and Volunteers for Salesforce alone hold such
  // forms, each in its package folders: every tag `<c:Name>` and every `$Resource` and `$Page` there, of a component, a
  // resource or a page the codebase defines. None of them stands in a comment or a string.
  {
    record: '0205',
    form: 'a Visualforce component, a static resource or a page that a page or a component names',
    is: (one) =>
      one.origin === 'parser:markup' &&
      isVisualforce(one) &&
      (one.via === 'tag' || (one.via === 'merge-field' && one.toType !== 'CustomLabel')),
    counts: {
      'npsp ApexComponent confirmed resolved': 316,
      'npsp ApexPage confirmed resolved': 2,
      'npsp StaticResource confirmed resolved': 52,
      'volunteers-for-salesforce ApexComponent confirmed resolved': 14,
      'volunteers-for-salesforce ApexPage confirmed resolved': 9,
      'volunteers-for-salesforce StaticResource confirmed resolved': 51,
    },
  },
  // The labels that the expressions of a page or a component name, and the pages that `apex:include` and
  // `apex:composition` name, which the org of work package 5 showed missing. NPSP, Volunteers for Salesforce and EDA
  // alone hold such forms in their package folders, and a script that searched them found as many. The labels that are
  // `external` are those of the packages NPSP builds on, as `$Label.npe01__Name`, and the one that is `unresolved`
  // stands in a comment of a page of Volunteers for Salesforce, which names a label the codebase does not define. None
  // of them stands in a string. Every page is one the codebase defines. The one label of a namespace of Salesforce, of
  // Coral Cloud, gives nothing.
  {
    record: '0208',
    form: 'a label that a page or a component names, or a page it includes',
    is: (one) =>
      one.origin === 'parser:markup' &&
      isVisualforce(one) &&
      ((one.via === 'merge-field' && one.toType === 'CustomLabel') ||
        (one.via === 'attribute' && one.toType === 'ApexPage')),
    counts: {
      'eda CustomLabel confirmed resolved': 1,
      'npsp ApexPage confirmed resolved': 45,
      'npsp CustomLabel confirmed external': 15,
      'npsp CustomLabel confirmed resolved': 829,
      'volunteers-for-salesforce ApexPage confirmed resolved': 3,
      'volunteers-for-salesforce CustomLabel confirmed resolved': 169,
      'volunteers-for-salesforce CustomLabel confirmed unresolved': 1,
    },
  },
  {
    record: '0209',
    form: 'an Aura application or a Lightning component that a page or a component starts with Lightning Out',
    is: (one) => one.origin === 'parser:markup' && isVisualforce(one) && one.via === 'text',
    counts: {
      'eda AuraDefinitionBundle probable resolved': 2,
      'npsp AuraDefinitionBundle probable resolved': 15,
      'npsp LightningComponentBundle probable resolved': 8,
    },
  },
  // The component that a selector of a style sheet of a Lightning web component names, which the org of work package 5
  // showed missing. Coral Cloud alone holds such a selector: one style sheet whose rules are of three components of the
  // codebase, each of which the template of the same bundle holds too. Each was read at its place by hand. The two
  // elements of base components that a style sheet of NPSP names give nothing.
  {
    record: '0225',
    form: 'a component that a selector of a style sheet of a Lightning web component names',
    is: (one) => one.origin === 'parser:javascript' && one.via === 'selector',
    counts: { 'coral-cloud LightningComponentBundle confirmed resolved': 3 },
  },
];

/**
 * The references of the sample whose tier the model of the standard objects moved, by their number, with their tier
 * with the model (decision record 0188). Each is a standard field of a standard object that the model holds, read in
 * Apex outside a text, and was `probable` because no file of the codebase defines it.
 */
const TIERS_WITH_THE_MODEL: Readonly<Record<number, ConfidenceTier>> = Object.fromEntries(
  [16, 18, 20, 21, 22, 23, 26, 46, 199, 202, 216, 229, 260, 265, 317, 326, 364, 366, 367, 373].map((n) => [
    n,
    'confirmed',
  ]),
);

/** A reference as the file holds it, without its number and its verdict. */
const lineOf = (one: Drawn): string => `${identityOf(one)}\t${one.resolution}`;

/** A reference as the analysis with the model reports it: at its place, with the tier it is given and its resolution. */
const reportedAs = (one: Drawn, tier: string): string => `${placeOf(one)}\t${tier}\t${one.resolution}`;

/** What the analysis reports of each codebase, as the sample is drawn from it, for the check of the draw. */
const population: Drawn[] = [];

describe('the sample of references of Phase 3', () => {
  it('was drawn at the commits that the manifest pins, and each reference of it has a verdict', () => {
    const commits = [...text.matchAll(/^# (\S+) ([0-9a-f]{40})$/gm)].map(
      (match) => `${match[1] ?? ''} ${match[2] ?? ''}`,
    );
    expect(commits.sort()).toEqual(manifest.corpus.map((one) => `${one.name} ${one.commit}`).sort());
    expect(sample.map((one) => one.n)).toEqual(Array.from({ length: SIZE }, (_, at) => at + 1));
    expect(sample.filter((one) => one.verdict !== 'right' && one.verdict !== 'wrong')).toEqual([]);
    // A wrong reference says why.
    expect(sample.filter((one) => one.verdict === 'wrong' && one.note === '')).toEqual([]);
    for (const column of ['kind', 'tier', 'origin'] as const) {
      const few = Object.entries(counted(sample.map((one) => one[column]))).filter(([, count]) => count < LEAST);
      expect(few, column).toEqual([]);
    }
    // The reading found none wrong. A later reading that finds one changes this line and the note.
    expect(counted(sample.map((one) => one.verdict))).toEqual({ right: 400 });
    // Each tier the model moved is of a reference of the sample, and another than the one it was drawn with.
    expect(
      Object.entries(TIERS_WITH_THE_MODEL)
        .filter(([n, tier]) => sample[Number(n) - 1]?.tier === tier || sample[Number(n) - 1] === undefined)
        .map(([n]) => n),
    ).toEqual([]);
  });

  for (const corpus of manifest.corpus) {
    const ofCorpus = sample.filter((one) => one.codebase === corpus.name);
    it.skipIf(!existsSync(join(corpora, corpus.name)))(
      `is reported for ${corpus.name} as it was read`,
      async () => {
        // The draw is held against the analysis without the model, as the sample was drawn.
        const drawnFrom = await analysed(corpus, AS_DRAWN);
        const all = ofPhase3(drawnFrom).map((reference) => drawnOf(corpus.name, reference));
        // One by one: NPSP alone reports more references than a call takes arguments.
        for (const one of all) if (!isAddedSince(one)) population.push(one);
        expect(missedSince(corpus.name, all)).toBe(0);
        const of = await analysed(corpus);
        const drawn = ofPhase3(of).map((one) => drawnOf(corpus.name, one));
        const reported = new Set(drawn.map((one) => reportedAs(one, one.tier)));
        const places = new Set(drawn.map(placeOf));
        // One that later work took away, since the analysis now names the fields in its place, is not reported any more.
        const right = ofCorpus.filter((one) => one.verdict === 'right' && !TAKEN_AWAY.has(identityOf(one)));
        expect(
          right
            .filter((one) => !reported.has(reportedAs(one, TIERS_WITH_THE_MODEL[one.n] ?? one.tier)))
            .map((one) => one.n),
        ).toEqual([]);
        const wrong = ofCorpus.filter((one) => one.verdict === 'wrong');
        expect(wrong.filter((one) => places.has(placeOf(one))).map((one) => one.n)).toEqual([]);
      },
      900_000,
    );
  }

  it.skipIf(downloaded.length < manifest.corpus.length)(
    'is the draw of the seed from what the analysis reports',
    () => {
      expect(new Set(population.map((one) => one.codebase)).size).toBe(manifest.corpus.length);
      const reported = new Set(population.map(identityOf));
      expect(ADDED_SINCE_THE_DRAW.filter((one) => !reported.has(one.identity))).toEqual([]);
      expect(
        SINCE_THE_DRAW.map((since) => since.change).filter((change) => change !== 'added' && change !== 'dropped'),
      ).toEqual([]);
      const addedLater = SINCE_THE_DRAW.filter((since) => since.change === 'added').map((since) => since.one);
      const dropped = SINCE_THE_DRAW.filter((since) => since.change === 'dropped').map((since) => since.one);
      expect(addedLater.map(identityOf).filter((identity) => !reported.has(identity))).toEqual([]);
      expect(dropped.map(identityOf).filter((identity) => reported.has(identity))).toEqual([]);
      for (const form of FORMS_SINCE_THE_DRAW) {
        const found = population.filter(form.is);
        expect(
          counted(found.map((one) => `${one.codebase} ${one.toType} ${one.tier} ${one.resolution}`)),
          form.form,
        ).toEqual(form.counts);
      }
      const later = new Set([...ADDED_SINCE_THE_DRAW.map((one) => one.identity), ...addedLater.map(identityOf)]);
      const isLater = (one: Drawn): boolean =>
        later.has(identityOf(one)) || FORMS_SINCE_THE_DRAW.some((form) => form.is(one));
      expect(drawSample([...population.filter((one) => !isLater(one)), ...dropped]).map(lineOf)).toEqual(
        sample.map(lineOf),
      );
    },
    900_000,
  );
});
