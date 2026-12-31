/**
 * `impact`: what refers to a component in a snapshot (decision record 0044), asked through the workspace.
 *
 * The answers for the fixture project are held against two things: golden files, which a person reviews, and the
 * answer key, from which a test works out what every answer must be. `engines-impact.test.ts` has the rules of
 * the walk on graphs written for them.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ImpactQuery, ImpactReport } from '../src/api/impact.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { buildKey, parentKey, type ComponentKey } from '../src/core/keys.ts';
import { CONFIDENCE_TIERS, type ConfidenceTier } from '../src/core/references.ts';
import { engineVersion } from '../src/core/version.ts';
import { openStore, type Store } from '../src/store/open.ts';
import {
  addCoverage,
  addIssue,
  ensureSource,
  insertSnapshot,
  readCoverage,
  removeIssues,
} from '../src/store/snapshots.ts';
import { FIXTURES_DIR, loadAnswerKey, tierInRepository, type KeyReference } from './helpers/answer-key.ts';
import { chainOf } from './helpers/impact-chain.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const T0 = '2026-01-31T09:30:00.000Z';
const OBJECTS = 'force-app/main/default/objects';
const AMOUNT = 'CustomField:invoice__c.amount__c';

interface Failure {
  code: string;
  message: string;
  hint?: string;
  details?: Record<string, unknown>;
}

async function failure(run: () => Promise<unknown>): Promise<Failure> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => Failure }).toJSON();
  }
  throw new Error('did not throw');
}

/**
 * A report without the two things that are not of the fixture project: the moment its snapshot was taken, which
 * differs from run to run, and the version of the engine that analysed it, which differs from release to release.
 * A test of its own holds the version against the engine.
 */
const timeless = (report: ImpactReport): unknown => ({
  ...report,
  snapshot: { ...report.snapshot, finishedAt: 'TIME', analysedBy: 'VERSION' },
});

/** What a test compares of an answer: each result with its depth and its confidence. */
const outline = (report: ImpactReport): (readonly [string, number, string])[] =>
  report.results.map((result) => [result.key, result.depth, result.confidence] as const);

/**
 * The types of the fixture project that no analyser reads yet, and those the analysis reads in part (decision record
 * 0101), with the number of components of each and whether it is read in part.
 */
const NOT_ANALYSED: readonly (readonly [string, number, boolean])[] = [
  ['ApexComponent', 1, true],
  ['ApexPage', 2, true],
  ['AuraDefinitionBundle', 2, true],
  ['CustomLabel', 1, false],
  ['CustomLabels', 1, false],
  ['CustomPermission', 1, false],
  ['CustomTab', 1, false],
  ['EmailFolder', 1, false],
  ['ExternalCredential', 1, false],
  ['FlexiPage', 1, false],
  ['GlobalValueSet', 1, false],
  ['LightningComponentBundle', 2, true],
];
/** Of them, the types whose components can name no field: the table of `engines/can-name.ts` has a line for each. */
const NAME_NO_FIELD: readonly string[] = [
  'CustomLabel',
  'CustomLabels',
  'CustomPermission',
  'EmailFolder',
  'GlobalValueSet',
];

/** The questions whose answers are golden files, as the plan of the phase lists them. */
const GOLDEN: readonly (readonly [string, string, string])[] = [
  ['a field that formulas and rules read', 'Invoice__c.Amount__c', 'amount'],
  ['a field of a standard object', 'Account.Tier__c', 'account-tier'],
  ['a standard field', 'User.Department', 'standard-field'],
  // The file of workflow rules of the object has the name of the object. The name alone means the object.
  ['an object', 'Invoice__c', 'object'],
  ['a field that nothing refers to', 'Invoice__c.Unused_Field__c', 'unreferenced'],
  ['a field that is reached through a chain of formulas', 'Invoice_Line__c.Quantity__c', 'chain'],
  // The questions of Phase 2. A flow is found beside its elements, and what calls it after them.
  ['a field a flow writes', 'Account.Risk_Score__c', 'risk-score'],
  ['a field a flow reads through a relationship', 'Account.Credit_Limit__c', 'credit-limit'],
  ['a field a field update writes', 'Invoice__c.Legacy_Code__c', 'legacy-code'],
  ['a record type', 'Invoice__c.Credit_Note', 'record-type'],
  ['a flow', 'Invoice_Recalculate', 'flow'],
  // An element is named after its flow. What calls the flow runs the element.
  ['an element of a flow', 'Invoice_Recalculate.Set_Amount', 'element'],
  // The questions of Phase 3. A member is found beside its class, and what refers to the class after it.
  ['a field a method writes', 'Invoice__c.Paid_Date__c', 'paid-date'],
  ['a field read only in a dynamic query', 'Invoice__c.Late_Fee__c', 'late-fee'],
  // What calls the method of the interface can run the method of the class that implements it.
  ['a method with callers through an interface', 'EmailNotifier.send', 'interface-method'],
  // A method named without its parameters is every overload of the name.
  ['a method with overloads', 'InvoicePricing.round', 'overloads'],
  ['a class', 'InvoiceService', 'class'],
  ['a trigger', 'InvoiceTrigger', 'trigger'],
  ['an Apex method a component calls', 'InvoiceController.recentInvoices', 'component-call'],
];
/** The questions about what a component refers to whose answers are golden files, as the plan of the phase lists them. */
const GOLDEN_OUTGOING: readonly (readonly [string, string, string])[] = [
  ['a method', 'InvoiceService.markPaid', 'mark-paid-outgoing'],
];
/**
 * The questions with a limit, and about what a component refers to through a call, whose answers are golden files, as
 * work package 1 of the Phase 4 plan asks (decision record 0111).
 */
const GOLDEN_WITH: readonly (readonly [string, string, ImpactQuery, string])[] = [
  ['the first ten of what refers to a field', 'Invoice__c.Amount__c', { limit: 10 }, 'amount-limit'],
  ['what a method that calls another refers to', 'InvoiceController.pay', { outgoing: true }, 'pay-outgoing'],
];

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'an impact question with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };

    /** A workspace with a copy of the fixture project as the source `fixture`, and an org that is only declared. */
    async function setUp(
      snapshots = 1,
    ): Promise<{ root: string; project: string; database: string; workspace: Workspace }> {
      const root = temp.next();
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n[sources.prod]\nkind = "org"\n',
      );
      const workspace = await openWorkspace({ root, env });
      for (let taken = 0; taken < snapshots; taken += 1) await workspace.snapshot('fixture');
      return { root, project: join(root, 'project'), database: join(root, '.orglens', 'orglens.db'), workspace };
    }

    function inStore<T>(database: string, work: (store: Store) => T): T {
      const store = openStore({ path: database, driver });
      try {
        return store.write(() => work(store));
      } finally {
        store.close();
      }
    }

    it.each(GOLDEN)('answers for %s as its golden file says', async (_what, component, file) => {
      const { workspace } = await setUp();
      const report = await workspace.impact('fixture', component);
      await expect(`${JSON.stringify(timeless(report), null, 2)}\n`).toMatchFileSnapshot(
        `./golden/impact/${file}.json`,
      );
    });

    it.each(GOLDEN_OUTGOING)('answers what %s refers to as its golden file says', async (_what, component, file) => {
      const { workspace } = await setUp();
      const report = await workspace.impact('fixture', component, { outgoing: true });
      await expect(`${JSON.stringify(timeless(report), null, 2)}\n`).toMatchFileSnapshot(
        `./golden/impact/${file}.json`,
      );
    });

    it.each(GOLDEN_WITH)('answers %s as its golden file says', async (_what, component, query, file) => {
      const { workspace } = await setUp();
      const report = await workspace.impact('fixture', component, query);
      await expect(`${JSON.stringify(timeless(report), null, 2)}\n`).toMatchFileSnapshot(
        `./golden/impact/${file}.json`,
      );
    });

    it('judges what calls the flow of an element that is deleted as behind what still works', async () => {
      const { workspace } = await setUp();
      const report = await workspace.impact('fixture', 'Invoice_Recalculate.Set_Amount', {
        change: { kind: 'delete' },
      });
      // The flow that starts it as a subflow names the flow, not the element: Salesforce saves the flow without it.
      expect(report.results.map(({ key, verdict, why }) => [key, verdict, why])).toEqual([
        ['Flow:invoice_after_save', 'reached', 'What it refers to still works.'],
        ['Flow:invoice_after_save#element:recalculate', 'reached', 'What it refers to still works.'],
      ]);
    });

    it('says which version of the engine analysed the snapshot, not which one answers', async () => {
      const { database, workspace } = await setUp();
      const report = await workspace.impact('fixture', 'Invoice__c.Amount__c');
      expect(report.snapshot.analysedBy).toBe(engineVersion());

      inStore(database, (store) => store.run("UPDATE snapshot_analysis SET engine_version = '0.0.0-older'"));
      const later = await workspace.impact('fixture', 'Invoice__c.Amount__c');
      expect(later.snapshot.analysedBy).toBe('0.0.0-older');
    });

    it('answers from an analysis written before the types read in part were kept as it did then', async () => {
      const { database, workspace } = await setUp();
      // An analysis of an earlier version: Apex was not among the types it read, and it kept no list of the types it
      // read in part (decision record 0101).
      inStore(database, (store) => {
        const types = JSON.parse(String(store.get('SELECT types FROM snapshot_analysis')?.['types'])) as string[];
        const before = types.filter((type) => type !== 'ApexClass' && type !== 'ApexTrigger');
        expect(before).toHaveLength(types.length - 2);
        store.run('UPDATE snapshot_analysis SET types = ?, read_in_part = NULL', JSON.stringify(before));
      });
      const report = await workspace.impact('fixture', 'Invoice__c.Amount__c');
      expect(report.notCovered.notAnalysed.map(({ type, readInPart }) => [type, readInPart])).toEqual([
        ['ApexClass', false],
        ['ApexComponent', false],
        ['ApexPage', false],
        ['ApexTrigger', false],
        ['AuraDefinitionBundle', false],
        ['CustomTab', false],
        ['ExternalCredential', false],
        ['FlexiPage', false],
        ['LightningComponentBundle', false],
      ]);
      expect(report).toMatchObject({ complete: false, mayMiss: false });
    });

    it('gives every component of the fixture the answer that the answer key implies', async () => {
      const { workspace } = await setUp();
      const answers = loadAnswerKey();
      // What the analysers must find so far, which are the references of Phases 1 and 2: of fields and rules, of
      // flows, of workflow rules, of record types, of field sets, of records of custom metadata, of the email
      // template, of the report type and of the quick action. Of the files of flows, the entries of Phase 3 too: the
      // methods and the variables of the Apex actions (decision record 0102). Of classes and triggers, the
      // declarations and the types their members use (decision record 0084), the fields, variables, tokens and DML of
      // their code (decision record 0087), their queries and searches (decision record 0088), their calls (decision
      // record 0089) and the names in their texts (decision records 0090 and 0092), with the tier a repository gives.
      // Of what the key calls a stretch, the three that the analysis finds count (`extraction-apex-resolver.test.ts`).
      const stretchFound = new Set([
        'ApexClass:dynamicaccess#method:statusdescribe() CustomField:invoice__c.status__c 45',
        'ApexClass:invoicequeries#method:matching(string,string) CustomObject:invoice__c 20',
        'ApexClass:invoiceselector#method:summaries() CustomObject:invoice__c 19',
      ]);
      const ofText = (reference: KeyReference): boolean =>
        reference.via === 'text' &&
        (!reference.stretch || stretchFound.has(`${reference.from} ${reference.to} ${String(reference.line)}`));
      const ofApexSoFar = (reference: KeyReference): boolean =>
        /\.(?:cls|trigger)$/.test(reference.file) &&
        (['extends', 'implements', 'uses-type', 'triggers-on', 'calls'].includes(reference.kind) ||
          ['field', 'token', 'dml', 'soql', 'sosl'].includes(reference.via) ||
          ofText(reference));
      const ofMarkupSoFar = (reference: KeyReference): boolean => /\/(?:lwc|aura|pages)\//.test(reference.file);
      const ofFlows = (reference: KeyReference): boolean => reference.file.includes('/flows/');
      // What the profile, the permission sets, the muting permission set and the group grant and hold (decision
      // record 0125).
      const ofAccess = (reference: KeyReference): boolean =>
        /^(?:Profile|PermissionSet|MutingPermissionSet|PermissionSetGroup):/.test(reference.from);
      const tierOf = tierInRepository(answers);
      const keyed = answers.references
        .filter(
          (reference) =>
            reference.phase === 1 ||
            reference.phase === 2 ||
            ofApexSoFar(reference) ||
            ofMarkupSoFar(reference) ||
            ofFlows(reference) ||
            ofAccess(reference),
        )
        .map((reference) => ({ ...reference, tier: tierOf(reference) }));
      const placeOf = (step: {
        from: string;
        to: string;
        kind: string;
        file: string | null;
        line: number | null;
        column: number | null;
      }): string =>
        `${step.from} ${step.kind} ${step.to} ${String(step.file)}:${String(step.line)}:${String(step.column)}`;
      const places = new Set(keyed.map(placeOf));
      const weaker = (a: ConfidenceTier, b: ConfidenceTier): ConfidenceTier =>
        CONFIDENCE_TIERS.indexOf(a) > CONFIDENCE_TIERS.indexOf(b) ? a : b;
      /** The flow of an element of a flow. A flow runs its elements and refers to what they refer to. */
      const flowOf = (one: string): string | undefined =>
        one.startsWith('Flow:') && one.includes('#element:') ? parentKey(one as ComponentKey) : undefined;
      /** What holds a component, and what holds that: the class of a method of an inner class, and the inner class. */
      const holders = (one: ComponentKey): ComponentKey[] => {
        const parent = parentKey(one);
        return parent === undefined ? [] : [parent, ...holders(parent)];
      };

      // Every component a reference of the key starts from or points at, and every component the key lists
      // of the types that are analysed. An object is asked about too when the key names only a field of it.
      const asked = new Set<ComponentKey>();
      for (const one of keyed.flatMap((reference) => [reference.from, reference.to])) asked.add(one);
      for (const one of answers.components) {
        if (
          /^(?:ApexClass|ApexPage|ApexTrigger|AuraDefinitionBundle|CustomObject|CustomField|CustomMetadata|EmailTemplate|FieldSet|Flow|LightningComponentBundle|MutingPermissionSet|PermissionSet|PermissionSetGroup|Profile|QuickAction|RecordType|ReportType|ValidationRule|Workflow[A-Za-z]*)$/.test(
            one.type,
          )
        ) {
          asked.add(one.key);
        }
      }
      for (const one of [...asked]) for (const holder of holders(one)) asked.add(holder);

      /** The answer for a component, from the key alone: level by level, the most certain way to each. */
      const implied = (start: ComponentKey): unknown[] => {
        const reached = new Map<ComponentKey, { depth: number; tier: ConfidenceTier }>();
        // The classes found beside a member, which the walk does not go on from until a reference of their own finds
        // them, at a later level.
        const beside = new Set<ComponentKey>();
        let level = [...asked].filter((one) => one === start || holders(one).includes(start));
        // What calls the flow of an element runs the element: the flow is part of the start.
        const startFlow = flowOf(start);
        if (startFlow !== undefined) level.push(startFlow as ComponentKey);
        for (const one of level) reached.set(one, { depth: 0, tier: 'confirmed' });
        for (let depth = 1; level.length > 0; depth += 1) {
          const found = new Map<ComponentKey, ConfidenceTier>();
          const from = new Set(level);
          for (const reference of keyed) {
            const near = reached.get(reference.to);
            if (near === undefined || !from.has(reference.to)) continue;
            if (reached.has(reference.from) && !beside.has(reference.from)) continue;
            const tier = weaker(near.tier, reference.tier);
            const best = found.get(reference.from);
            found.set(reference.from, best === undefined || weaker(best, tier) === best ? tier : best);
          }
          // A flow is found beside its elements, as certain as the most certain of them.
          for (const [one, tier] of [...found]) {
            const of = flowOf(one) as ComponentKey | undefined;
            if (of === undefined || reached.has(of)) continue;
            const best = found.get(of);
            found.set(of, best === undefined || weaker(best, tier) === best ? tier : best);
          }
          // A class is found beside its members, and the class around an inner class too, as certain as the most
          // certain of them, unless a reference of its own finds it. The walk does not go on from it: a member runs
          // alone (decision record 0098). A reference of its own that finds it later gives it that depth, and the walk
          // goes on from it. The fixture has no initialiser, which brings the constructors of its class.
          const classes = new Map<ComponentKey, ConfidenceTier>();
          for (const [one, tier] of found) {
            if (!/^Apex(?:Class|Trigger):/.test(one)) continue;
            for (const holder of holders(one)) {
              if (reached.has(holder) || found.has(holder)) continue;
              const best = classes.get(holder);
              classes.set(holder, best === undefined || weaker(best, tier) === best ? tier : best);
            }
          }
          for (const [one, tier] of [...found, ...classes]) reached.set(one, { depth, tier });
          for (const one of found.keys()) beside.delete(one);
          for (const one of classes.keys()) beside.add(one);
          level = [...found.keys()];
        }
        return [...reached]
          .filter(([, how]) => how.depth > 0)
          .map(([one, how]) => [one, how.depth, how.tier])
          .sort(([a, depthA], [b, depthB]) => Number(depthA) - Number(depthB) || (String(a) < String(b) ? -1 : 1));
      };

      let results = 0;
      let viaCalls = 0;
      for (const component of [...asked].sort()) {
        const report = await workspace.impact('fixture', component);
        expect([component, outline(report)]).toEqual([component, implied(component)]);
        // Every reference of every chain is one the key holds, at the place the key gives it. A chain is
        // followed from result to result, and ends at the component, at something it contains or at the flow of
        // the element it is. A flow is found by the reference of one of its elements, and a class by the reference
        // of one of its members.
        for (const result of report.results) {
          const chain = chainOf(report.results, result);
          expect(chain).toHaveLength(result.depth);
          // A result is reached through a call where a step of its chain calls something that is not of the start,
          // which only the last step reaches (decision record 0111).
          expect([result.key, result.viaCalls]).toEqual([
            result.key,
            chain.slice(0, -1).some((step) => step.kind === 'calls'),
          ]);
          if (result.viaCalls) viaCalls += 1;
          expect(chain.map(placeOf).filter((step) => !places.has(step))).toEqual([]);
          const { from } = result.reference;
          const ofApex = /^Apex(?:Class|Trigger):/.test(from) ? holders(from) : [];
          expect([from, flowOf(from), ...ofApex]).toContain(result.key);
          chain.forEach((step, at) => {
            const next = chain[at + 1]?.from ?? step.to;
            expect(next === step.to ? next : flowOf(next)).toBe(step.to);
          });
          const last = chain.at(-1)?.to;
          expect(
            last === component ||
              last === flowOf(component) ||
              (last !== undefined && holders(last).includes(component)),
          ).toBe(true);
        }
        results += report.results.length;
      }
      // The numbers say that the loop asked what it was meant to ask. They move with the fixture. The classes and
      // triggers, the members the key names and the inner classes they are in added 109 and 101, what their code
      // reads, writes and names 29 and 198, what their queries and searches read 6 and 90, their calls 12 and 177,
      // the names in their texts 5 and 51, and the names that a record of custom metadata and a field set hold 0 and
      // 18. The two Lightning web components added 2 and 25, the Aura component 1 and 23, and the two Visualforce
      // pages 2 and 4. The classes found beside their members (decision record 0098) added 0 and 422, the methods
      // and the variable of the two Apex actions of flows (decision record 0102) 0 and 20, the two classes of
      // Phase 4, with their members, 16 and 52, and the profile, the permission sets, the muting permission set and
      // the group, with the application and the tab they grant, 7 and 149 (decision record 0125). The two methods
      // of a class of Phase 4 that name a custom label and a Visualforce page added 2 and 7 (decision record 0136). The
      // trigger of the gate whose statement starts with `Trigger.` added 1 and 2 (decision record 0155), and the class of
      // the gate whose private helper has the name of a method of `Http` 3 and 2 (decision record 0156), and the class of
      // the gate that updates the records of a query of a text 2 and 2 (decision record 0157), and the flow of the gate
      // that reads the lookup field of a line 4 and 10 (decision record 0159). The page the application assigns added 1
      // and 7: the application in the answers about the page, the object and the tab, and in the answer about the page
      // the profile and the permission sets that grant the application, and the group that holds the sets (decision
      // record 0160). The Visualforce email template and the Visualforce component it holds added 2 and 5: the
      // template in the answers about the component, the two objects of its records and the two fields its merge fields
      // read (decision record 0163). The two flows of the gate whose actions are of other kinds than Apex, and the Aura
      // component one of them runs, added 7 and 31: the flows and their elements in the answers about what their
      // actions run and about what those refer to, and the object one of them is triggered on (decision record 0164).
      // The class of the gate whose aggregate query groups the lines of invoices by the status of their invoice added
      // 2 and 8: the class and its method in the answers about the object of the lines, the lookup field of a line, the
      // status of the invoice and the object of the invoice. The class of the gate whose helper picks the field of a
      // query by the object it is handed added 6 and 23: the class and its methods in the answers about the objects and
      // the fields the queries read, and about the methods they call (decision record 0170). The class of the gate that
      // runs a query for each record of custom metadata, of the object one field of the record names and the field
      // another names, with the text field and the two records that give it a value, added 5 and 22: the class and its
      // method in the answers about the type, its two fields, the two objects and the two fields the query reads and
      // the two fields that the formula of one of them reads, and the records in the answers about the two fields
      // (decision record 0171). The class of the gate whose helper gives back a list of fields or a whole query, as a
      // flag of its call chooses, added 4 and 11: the class and its methods in the answers about the object, the two
      // fields the queries read and the method they call (decision record 0173). The lists of texts that two queries
      // join, whose items the analysis follows since the gate, added 0 and 11: the two methods that run the queries, in
      // the answers about the five fields the items name and about the three that two of those fields lead to, and the
      // class of one of the methods in three of those answers (decision record 0180). The five record variables whose
      // objects the analysis reads since the gate added 5 and 9: each in the answer about its object, and what refers
      // to the flow of two of them, the flow that starts one and the permission set and the group that grant the
      // other (decision record 0196). The page layout of the gate added 5 and 23: itself, the two fields made for it
      // and the two standard fields only it names, and the layout in the answers about the 15 fields and the page it
      // names, about the two objects of those fields and, a step further, about three fields, a class and the object
      // `Account` (decision record 0228). The profile that assigns the layout, as run 83 of "Live org" showed, added 0
      // and 17: the profile behind the layout, in the answers about the layout, 14 fields and two objects that did not
      // hold it before. The three report types whose joins are a lookup field with its object, the activities and the
      // campaign history added 16 and 23: themselves and 13 fields and objects only they name, and each report type in
      // the answers about the 14 fields it lists or joins by and about the objects they are of (decision record 0252).
      expect(asked.size).toBe(435);
      expect(results).toBe(2214);
      // Of them, 304 are reached through a call: callers of callers, the classes found beside them, the flows and
      // components that start a method that refers to the component, and, 5 times each, the permission set that
      // grants the screen flow whose Apex action calls such a method, and the group that holds the set.
      expect(viaCalls).toBe(304);

      // The fields the key lists as referred to by nothing have an empty answer.
      for (const component of answers.unreferenced) {
        expect((await workspace.impact('fixture', component)).results).toEqual([]);
      }
    });

    it('says in every answer which types it does not cover, and that nothing it covers is missing', async () => {
      const { workspace } = await setUp();
      const report = await workspace.impact('fixture', AMOUNT);
      expect(report).toMatchObject({
        snapshot: { id: 1, source: 'fixture', kind: 'git', status: 'complete' },
        component: { key: AMOUNT, type: 'CustomField', name: 'Invoice__c.Amount__c' },
        parts: 0,
        direction: 'incoming',
        depth: null,
        beyondDepth: false,
        minConfidence: 'possible',
        unresolved: [],
        complete: false,
        mayMiss: false,
      });
      // Of the types that are not analysed, the answer names those whose components can name a field: a label, the
      // file of labels, a custom permission, a folder and a global value set cannot (decision record 0073). The
      // table has no line for an external credential yet, so it stays. A named credential is read (record 0097).
      // What is not read of a page and of the two kinds of component can name a field (decision record 0101).
      expect(report.notCovered).toEqual({
        notAnalysed: NOT_ANALYSED.filter(([type]) => !NAME_NO_FIELD.includes(type)).map(([type, held, readInPart]) => ({
          type,
          listed: held,
          retrieved: held,
          listing: 'ok',
          readInPart,
        })),
        partial: [],
        readErrors: 0,
        analysisErrors: 0,
        // The path of a flow that is not followed, which the answer key calls unknown. It ends in a field of the
        // name that is asked about. And four places of Apex that the key calls unknown, which bear on every answer:
        // two fields and a class the caller names by a text, of no known object, and a field of a query whose
        // object the caller names too.
        analysisWarnings: 5,
        hiddenCode: [],
        notHeld: 0,
        // A snapshot of a repository has no rows of the Dependency API, so none of a component an org did not list.
        notListed: [],
        notListedCutOff: [],
      });
      // The file of labels names labels, and a custom permission names custom permissions: so they stay for an
      // answer about one of their own.
      const named = async (component: string): Promise<string[]> =>
        (await workspace.impact('fixture', component)).notCovered.notAnalysed.map((gap) => gap.type);
      const nameAField = NOT_ANALYSED.map(([type]) => type).filter((type) => !NAME_NO_FIELD.includes(type));
      const and = (type: string): string[] => [...nameAField, type].sort();
      expect(await named('CustomLabel:Overdue_Notice')).toEqual(and('CustomLabels'));
      expect(await named('Approve_Large_Invoices')).toEqual(and('CustomPermission'));
    });

    /** A file of metadata of a type, with the elements that are given. */
    const xml = (type: string, body: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;

    /**
     * A workspace whose source `work` holds one object with two fields, and nothing of a type that is not
     * analysed. The field `Heavy__c` has the formula that is given. A flow `Ship` on the records of the object
     * has the elements that are given, if any.
     */
    async function parcels(
      formula = 'Weight__c &gt; 30',
      elements?: string,
    ): Promise<{ database: string; workspace: Workspace }> {
      const root = temp.next();
      if (elements !== undefined) {
        const flows = join(root, 'force-app', 'main', 'default', 'flows');
        mkdirSync(flows, { recursive: true });
        const start =
          '    <start>\n        <object>Parcel__c</object>\n        <triggerType>RecordAfterSave</triggerType>\n    </start>\n';
        writeFileSync(
          join(flows, 'Ship.flow-meta.xml'),
          xml('Flow', `    <status>Active</status>\n${start}${elements}`),
        );
      }
      const object = join(root, OBJECTS, 'Parcel__c');
      mkdirSync(join(object, 'fields'), { recursive: true });
      writeFileSync(join(root, 'orglens.toml'), 'schema_version = 1\n[sources.work]\nkind = "git"\n');
      writeFileSync(join(root, 'sfdx-project.json'), '{ "packageDirectories": [{ "path": "force-app" }] }\n');
      writeFileSync(join(object, 'Parcel__c.object-meta.xml'), xml('CustomObject', '    <label>Parcel</label>\n'));
      writeFileSync(
        join(object, 'fields', 'Weight__c.field-meta.xml'),
        xml('CustomField', '    <fullName>Weight__c</fullName>\n    <type>Number</type>\n'),
      );
      writeFileSync(
        join(object, 'fields', 'Heavy__c.field-meta.xml'),
        xml(
          'CustomField',
          `    <fullName>Heavy__c</fullName>\n    <formula>${formula}</formula>\n    <type>Checkbox</type>\n`,
        ),
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('work');
      return { database: join(root, '.orglens', 'orglens.db'), workspace };
    }
    const NOTHING = {
      notAnalysed: [],
      partial: [],
      readErrors: 0,
      analysisErrors: 0,
      analysisWarnings: 0,
      hiddenCode: [],
      notHeld: 0,
      notListed: [],
      notListedCutOff: [],
    };

    /**
     * A workspace whose source `work` holds an object with a Lightning page for its records, and a second object
     * with a lookup to the first and a rule that reads the lookup. The first object names the page as what
     * overrides its action `View`, unless that is left out. The page can be left out too, and the first object
     * can have a sharing reason.
     */
    async function invoicePage({ overridden = true, page = true, reason = false } = {}): Promise<Workspace> {
      const root = temp.next();
      const invoice = join(root, OBJECTS, 'Invoice__c');
      const payment = join(root, OBJECTS, 'Payment__c');
      const pages = join(root, 'force-app', 'main', 'default', 'flexipages');
      for (const folder of [invoice, join(payment, 'fields'), join(payment, 'validationRules'), pages]) {
        mkdirSync(folder, { recursive: true });
      }
      writeFileSync(join(root, 'orglens.toml'), 'schema_version = 1\n[sources.work]\nkind = "git"\n');
      writeFileSync(join(root, 'sfdx-project.json'), '{ "packageDirectories": [{ "path": "force-app" }] }\n');
      const override = [
        '    <actionOverrides>',
        '        <actionName>View</actionName>',
        '        <content>Invoice_Record_Page</content>',
        '        <formFactor>Large</formFactor>',
        '        <skipRecordTypeSelect>false</skipRecordTypeSelect>',
        '        <type>Flexipage</type>',
        '    </actionOverrides>',
        '',
      ].join('\n');
      writeFileSync(
        join(invoice, 'Invoice__c.object-meta.xml'),
        xml('CustomObject', `${overridden ? override : ''}    <label>Invoice</label>\n`),
      );
      if (page) {
        writeFileSync(
          join(pages, 'Invoice_Record_Page.flexipage-meta.xml'),
          xml('FlexiPage', '    <masterLabel>Invoice record page</masterLabel>\n    <type>RecordPage</type>\n'),
        );
      }
      if (reason) {
        mkdirSync(join(invoice, 'sharingReasons'));
        writeFileSync(
          join(invoice, 'sharingReasons', 'Billed__c.sharingReason-meta.xml'),
          xml('SharingReason', '    <fullName>Billed__c</fullName>\n    <label>Billed</label>\n'),
        );
      }
      writeFileSync(join(payment, 'Payment__c.object-meta.xml'), xml('CustomObject', '    <label>Payment</label>\n'));
      writeFileSync(
        join(payment, 'fields', 'Invoice__c.field-meta.xml'),
        xml(
          'CustomField',
          '    <fullName>Invoice__c</fullName>\n    <referenceTo>Invoice__c</referenceTo>\n    <type>Lookup</type>\n',
        ),
      );
      writeFileSync(
        join(payment, 'validationRules', 'Needs_Invoice.validationRule-meta.xml'),
        xml(
          'ValidationRule',
          '    <fullName>Needs_Invoice</fullName>\n    <errorConditionFormula>ISBLANK(Invoice__c)</errorConditionFormula>\n',
        ),
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('work');
      return workspace;
    }

    it('is complete for a snapshot whose every type was analysed', async () => {
      const { workspace } = await parcels();
      const report = await workspace.impact('work', 'Parcel__c.Weight__c');
      expect(outline(report)).toEqual([['CustomField:parcel__c.heavy__c', 1, 'confirmed']]);
      expect(report).toMatchObject({ complete: true, mayMiss: false, notCovered: NOTHING });
      // The other way round too: the snapshot holds both ends.
      expect(await workspace.impact('work', 'Parcel__c.Heavy__c', { outgoing: true })).toMatchObject({
        results: [{ key: 'CustomField:parcel__c.weight__c' }],
        complete: true,
        notCovered: NOTHING,
      });
    });

    it('names a type read in part where what is not read of it can name what the answer is about', async () => {
      const { database, workspace } = await parcels();
      const root = dirname(dirname(database));
      const add = (path: string, text: string): void => {
        const file = join(root, 'force-app', 'main', 'default', path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      };
      const version = '    <apiVersion>65.0</apiVersion>\n';
      add('classes/Ship.cls', 'public class Ship {\n    public static void go() {}\n}\n');
      add('classes/Ship.cls-meta.xml', xml('ApexClass', `${version}    <status>Active</status>\n`));
      add('triggers/ParcelTrigger.trigger', 'trigger ParcelTrigger on Parcel__c (before insert) {\n}\n');
      add('triggers/ParcelTrigger.trigger-meta.xml', xml('ApexTrigger', `${version}    <status>Active</status>\n`));
      add('lwc/parcelCard/parcelCard.html', '<template>\n    <p>{label}</p>\n</template>\n');
      add(
        'lwc/parcelCard/parcelCard.js',
        "import { LightningElement } from 'lwc';\n\nexport default class ParcelCard extends LightningElement {}\n",
      );
      add(
        'lwc/parcelCard/parcelCard.js-meta.xml',
        xml('LightningComponentBundle', `${version}    <isExposed>false</isExposed>\n`),
      );
      await workspace.snapshot('work');
      const card = { type: 'LightningComponentBundle', listed: 1, retrieved: 1, listing: 'ok', readInPart: true };
      // An expression of a template and a text of the JavaScript can name a field (decision record 0101).
      expect(await workspace.impact('work', 'Parcel__c.Weight__c')).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: { ...NOTHING, notAnalysed: [card] },
      });
      // The file of metadata of a bundle, which is not read, can name a class that gives the values of a property.
      const ofCard = { complete: false, mayMiss: false, notCovered: { ...NOTHING, notAnalysed: [card] } };
      expect(await workspace.impact('work', 'Ship')).toMatchObject(ofCard);
      expect(await workspace.impact('work', 'Ship.go')).toMatchObject(ofCard);
      // Nothing of a component can name a trigger. The trigger is analysed.
      expect(await workspace.impact('work', 'ParcelTrigger')).toMatchObject({ complete: true, notCovered: NOTHING });

      // A merge field of a page can name a method of a class. Once a type stays, what is read in part can refer
      // through it as well (decision record 0073).
      add('pages/Ships.page', '<apex:page>\n    {!$Label.Ships}\n</apex:page>\n');
      add('pages/Ships.page-meta.xml', xml('ApexPage', `${version}    <label>Ships</label>\n`));
      await workspace.snapshot('work');
      const page = { type: 'ApexPage', listed: 1, retrieved: 1, listing: 'ok', readInPart: true };
      expect(await workspace.impact('work', 'Ship')).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: { ...NOTHING, notAnalysed: [page, card] },
      });
      // What a component refers to names a type read in part only where the component or a result is of it.
      expect(await workspace.impact('work', 'Ship', { outgoing: true })).toMatchObject({ complete: true });
      expect((await workspace.impact('work', 'ApexPage:Ships', { outgoing: true })).notCovered.notAnalysed).toEqual([
        page,
      ]);
    });

    it('is not complete where a class has no code, and may miss something where a class cannot be parsed', async () => {
      const { database, workspace } = await parcels();
      const classes = join(dirname(dirname(database)), 'force-app', 'main', 'default', 'classes');
      mkdirSync(classes, { recursive: true });
      const meta = xml('ApexClass', '    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n');
      // A class whose code Salesforce hides, as it does for a managed package: what it refers to is not known. The
      // answer counts it apart from the warnings (decision record 0253).
      writeFileSync(join(classes, 'Ship.cls'), '(hidden)');
      writeFileSync(join(classes, 'Ship.cls-meta.xml'), meta);
      await workspace.snapshot('work');
      const hidden = { ...NOTHING, hiddenCode: [{ type: 'ApexClass', components: 1 }] };
      expect(await workspace.impact('work', 'Parcel__c.Weight__c')).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: hidden,
      });
      expect(await workspace.impact('work', 'Ship', { outgoing: true })).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: hidden,
      });
      // What refers to the class does not depend on its code.
      expect(await workspace.impact('work', 'Ship')).toMatchObject({ complete: true, notCovered: NOTHING });

      // A class that cannot be parsed is an error: what it refers to is a reference of a type the answer covers.
      writeFileSync(join(classes, 'Crate.cls'), 'public class Crate {\n    public void pack( {\n}\n');
      writeFileSync(join(classes, 'Crate.cls-meta.xml'), meta);
      await workspace.snapshot('work');
      expect(await workspace.impact('work', 'Parcel__c.Weight__c')).toMatchObject({
        complete: false,
        mayMiss: true,
        notCovered: { ...hidden, analysisErrors: 1 },
      });
    });

    it('is not complete when the analysis did not follow a name, and does not call that a miss', async () => {
      // Nothing says where the relationship leads, so the field after it is not looked up. It may be the one
      // that is asked about.
      const { workspace } = await parcels('Mystery__r.Weight__c &gt; 30');
      const report = await workspace.impact('work', 'Parcel__c.Weight__c');
      expect(report.results).toEqual([]);
      expect(report).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: { ...NOTHING, analysisWarnings: 1 },
      });
      // The warning is about the formula of Heavy__c. What Heavy__c refers to may lack a field, and what refers to
      // Heavy__c lacks nothing for it: a reference from what is asked about never refers to it. What Weight__c
      // refers to is not walked from Heavy__c (decision record 0074).
      expect(await workspace.impact('work', 'Parcel__c.Heavy__c', { outgoing: true })).toMatchObject({
        complete: false,
        notCovered: { ...NOTHING, analysisWarnings: 1 },
      });
      for (const [component, outgoing] of [
        ['Parcel__c.Heavy__c', false],
        ['Parcel__c.Weight__c', true],
        ['Parcel__c', false],
      ] as const) {
        expect(await workspace.impact('work', component, { outgoing })).toMatchObject({
          complete: true,
          notCovered: NOTHING,
        });
      }
    });

    it('does not count a path that was not followed for an answer that holds nothing its names can be', async () => {
      const { workspace } = await parcels('Mystery__r.Width__c &gt; 30');
      // Width__c can be a field of any object, but not Weight__c: the answer about Weight__c is complete.
      expect(await workspace.impact('work', 'Parcel__c.Weight__c')).toMatchObject({
        complete: true,
        notCovered: NOTHING,
      });
    });

    it('counts a field of a flow element behind a record of no known object for an answer about a field of its name', async () => {
      // The element updates the record behind a lookup the snapshot does not hold, and sets its field Weight__c.
      // Before decision record 0074, only the record had a warning, and that warning did not name the field.
      const { workspace } = await parcels(
        undefined,
        [
          '    <recordUpdates>',
          '        <name>Save_Box</name>',
          '        <inputReference>$Record.ns__Box__r</inputReference>',
          '        <inputAssignments>',
          '            <field>Weight__c</field>',
          '            <value><numberValue>1</numberValue></value>',
          '        </inputAssignments>',
          '    </recordUpdates>',
          '',
        ].join('\n'),
      );
      const counted = async (component: string, outgoing = false): Promise<number> =>
        (await workspace.impact('work', component, { outgoing })).notCovered.analysisWarnings;
      // The field: the warning of the field. The object: that of the record, whose object it can be, and that of
      // the field, which it holds. What refers to Heavy__c: neither. What the element refers to: both.
      expect(await counted('Parcel__c.Weight__c')).toBe(1);
      expect(await counted('Parcel__c')).toBe(2);
      expect(await counted('Parcel__c.Heavy__c')).toBe(0);
      expect(await counted('Ship.Save_Box', true)).toBe(2);
    });

    it('may miss something when the snapshot holds nothing of a type that the analysis reads', async () => {
      const { database, workspace } = await parcels();
      // What an org leaves behind that lists four rules and hands out none, and that cannot list its reports.
      inStore(database, (store) => {
        addCoverage(store, 1, {
          type: 'ValidationRule',
          listed: 4,
          retrieved: 0,
          analysed: 0,
          listing: 'ok',
          note: null,
        });
        addCoverage(store, 1, { type: 'Report', listed: 0, retrieved: 0, analysed: 0, listing: 'failed', note: null });
      });
      const report = await workspace.impact('work', 'Parcel__c.Weight__c');
      // A rule may read the field. Rules are analysed, so the answer claims to cover them, and it cannot.
      expect(report).toMatchObject({
        complete: false,
        mayMiss: true,
        notCovered: {
          ...NOTHING,
          partial: [{ type: 'ValidationRule', listed: 4, retrieved: 0, listing: 'ok' }],
          notAnalysed: [{ type: 'Report', listed: 0, retrieved: 0, listing: 'failed' }],
        },
      });
      // An analysis that an older version wrote kept no list of the types it read.
      inStore(database, (store) => store.run('UPDATE snapshot_analysis SET types = NULL'));
      expect((await workspace.impact('work', 'Parcel__c.Weight__c')).notCovered).toMatchObject({
        partial: [],
        notAnalysed: [{ type: 'Report' }, { type: 'ValidationRule' }],
      });
    });

    it('may miss something when a folder of the source was not read', async () => {
      const { root } = await setUp(0);
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\npaths = ["force-app", "not-there"]\n',
      );
      const again = await openWorkspace({ root, env });
      expect((await again.snapshot('fixture')).snapshot.status).toBe('partial');
      const report = await again.impact('fixture', AMOUNT);
      expect(report.snapshot.status).toBe('partial');
      // 8 fields and validation rules, 10 elements of flows and the 4 flows they are of, an element that calls one
      // of those flows, 2 workflow rules and an outbound message, a field set, 2 records of custom metadata, the
      // email template with the alert that sends it and the element of a flow that starts the alert, the report type
      // and the quick action. And 33 members of classes: 25 that read, write or name the field, among them a
      // constant that holds its token, 13 that query it, 4 of them in a text, and one that reads the field set that
      // holds it, one that reads the formula field `Total__c`, one that queries the formula field `Summary__c`, 2 that
      // query the formula field `Late_Fee__c` in a text, one of them where a record of custom metadata holds its
      // name, and 4 that read or query `Grand_Total__c`. And 6 members that call one of those, and a trigger that
      // calls one of them. And the Lightning web component that imports the field, and the Aura component that loads
      // it with `force:recordData`. And beside the members, the 20 classes they are of, and the inner class one of
      // them is of (decision record 0098). And the profile and the two permission sets that grant the field, and the
      // group that holds the two (decision record 0125). And the page layout that shows it (decision record 0228).
      expect(report.results).toHaveLength(106);
      // The error names no type, so nothing says that what is missing is of a type the answer does not cover.
      expect(report).toMatchObject({ complete: false, mayMiss: true, notCovered: { partial: [], readErrors: 1 } });
    });

    it('may miss something when a file of an analysed type could not be read', async () => {
      const { project, workspace } = await setUp(0);
      writeFileSync(
        join(project, OBJECTS, 'Invoice__c', 'fields', 'Total__c.field-meta.xml'),
        '<CustomField xmlns="x"><label>Total',
      );
      const taken = await workspace.snapshot('fixture');
      expect([taken.snapshot.status, taken.analysis?.complete]).toEqual(['complete', false]);
      const report = await workspace.impact('fixture', AMOUNT);
      // The field that could not be read, and the one that is reached through it, are not in the answer, and neither
      // are the 5 methods that read only those fields, and the 3 that reach the field only through calls of them,
      // and 3 classes and an inner class of which only such members were found.
      expect(report.results.map((result) => result.key)).not.toContain('CustomField:invoice__c.total__c');
      expect(report.results).toHaveLength(92);
      expect(report).toMatchObject({
        complete: false,
        mayMiss: true,
        notCovered: { partial: [], readErrors: 0, analysisErrors: 1 },
      });
    });

    it('counts a class whose code is hidden apart from the warnings, in every answer but one about that class', async () => {
      const { project, workspace } = await setUp(0);
      const CLASS = 'ApexClass:invoiceservice';
      await workspace.snapshot('fixture');
      const [field, own] = [await workspace.impact('fixture', AMOUNT), await workspace.impact('fixture', CLASS)];
      writeFileSync(join(project, 'force-app/main/default/classes/InvoiceService.cls'), '(hidden)');
      const taken = await workspace.snapshot('fixture');
      expect([taken.snapshot.status, taken.analysis?.complete]).toEqual(['complete', true]);
      const hiddenCode = [{ type: 'ApexClass', components: 1 }];
      // The report counts the class, and its issue is a note: nobody can make Salesforce show the code (decision
      // record 0253).
      expect(taken.outOfReach).toEqual({ hiddenCode, unknownTypes: [] });
      expect(taken.issues.filter((one) => one.component === CLASS)).toMatchObject([
        { severity: 'info', code: 'APEX_NO_CODE', stage: 'analysis' },
      ]);
      // It is counted, and does not make the answer miss something (decision record 0043).
      expect(field.notCovered.hiddenCode).toEqual([]);
      expect(await workspace.impact('fixture', AMOUNT)).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: { readErrors: 0, analysisWarnings: field.notCovered.analysisWarnings, hiddenCode },
      });
      // What the class refers to is not known, which an answer about what refers to the class does not depend on.
      expect((await workspace.impact('fixture', CLASS)).notCovered).toMatchObject({
        analysisWarnings: own.notCovered.analysisWarnings,
        hiddenCode: [],
      });
    });

    it('counts every component whose code is hidden once, by type, and a class without a file of code as a warning', async () => {
      const { project, database, workspace } = await setUp(0);
      await workspace.snapshot('fixture');
      const before = await workspace.impact('fixture', AMOUNT);
      const accessBefore = await workspace.access('fixture', AMOUNT);
      expect([before.notCovered.hiddenCode, accessBefore.notCovered.hiddenCode]).toEqual([[], []]);
      const from = join(project, 'force-app', 'main', 'default');
      const meta = (type: string, inside: string): string =>
        `<${type} xmlns="http://soap.sforce.com/2006/04/metadata"><apiVersion>65.0</apiVersion>${inside}</${type}>\n`;
      // Two classes, a bundle of which two files are hidden, and a flow whose file holds only settings.
      for (const name of ['Barge', 'Ferry']) {
        writeFileSync(join(from, 'classes', `${name}.cls`), '(hidden)');
        writeFileSync(join(from, 'classes', `${name}.cls-meta.xml`), meta('ApexClass', ''));
      }
      mkdirSync(join(from, 'lwc', 'raft'), { recursive: true });
      for (const file of ['raft.js', 'raft.html']) writeFileSync(join(from, 'lwc', 'raft', file), '(hidden)');
      writeFileSync(join(from, 'lwc', 'raft', 'raft.js-meta.xml'), meta('LightningComponentBundle', ''));
      writeFileSync(join(from, 'flows', 'Sluice.flow-meta.xml'), meta('Flow', '<label>Sluice</label>'));
      const id = (await workspace.snapshot('fixture')).snapshot.id;
      // A class that an org handed out without its file of code. That hides nothing, so it stays a warning. A repository
      // never leaves it: such a class is an error of its reading.
      inStore(database, (store) =>
        store.run(
          `INSERT INTO snapshot_issue (snapshot_id, severity, code, component_key, message, details, stage)
           VALUES (?, 'warning', 'APEX_NO_CODE', 'ApexClass:punt', 'm', ?, 'analysis')`,
          id,
          JSON.stringify({ path: 'classes/Punt.cls-meta.xml' }),
        ),
      );
      const taken = await workspace.coverage('fixture');
      const hiddenCode = [
        { type: 'ApexClass', components: 2 },
        { type: 'Flow', components: 1 },
        { type: 'LightningComponentBundle', components: 1 },
      ];
      expect(taken.outOfReach).toEqual({ hiddenCode, unknownTypes: [] });
      expect(
        taken.issues
          .filter((one) => /ferry|raft|sluice|punt/.test(one.component ?? ''))
          .map((one) => `${one.severity} ${one.code} ${one.component ?? ''}`)
          .sort(),
      ).toEqual([
        'info APEX_NO_CODE ApexClass:ferry',
        'info CODE_HIDDEN LightningComponentBundle:raft',
        'info FLOW_NO_CONTENT Flow:sluice',
        'warning APEX_NO_CODE ApexClass:punt',
      ]);
      const after = await workspace.impact('fixture', AMOUNT);
      expect(after.notCovered.hiddenCode).toEqual(hiddenCode);
      expect(after.notCovered.analysisWarnings).toBe(before.notCovered.analysisWarnings + 1);
      // Who is given access to a field is asked of classes and triggers, and of no other code.
      const access = await workspace.access('fixture', AMOUNT);
      expect(access.notCovered).toMatchObject({
        analysisWarnings: accessBefore.notCovered.analysisWarnings + 1,
        hiddenCode: [{ type: 'ApexClass', components: 2 }],
      });
      expect([access.complete, access.mayMiss]).toEqual([false, false]);
    });

    it('may miss something when a warning outside the logic tier is about a type the answer covers', async () => {
      const { database, workspace } = await setUp();
      const warn = (types: string[]): void => {
        inStore(database, (store) => {
          addIssue(store, 1, {
            severity: 'warning',
            code: 'RESOLVE_FAILED',
            message: 'Something could not be read as metadata.',
            componentKey: null,
            details: { at: 'somewhere', types, tier: 'other' },
          });
        });
      };
      // What a snapshot of an org leaves behind for a file in the folder of a type that is not analysed.
      warn(['CustomTab']);
      expect(await workspace.impact('fixture', AMOUNT)).toMatchObject({
        mayMiss: false,
        notCovered: { readErrors: 0 },
      });
      // A list view is outside the logic tier too. Once the analysis says that it read the type, an answer covers
      // it. Analysed components alone do not make it covered: the analysis does not count them for a type it does not
      // name (decision record 0084).
      warn(['ListView', 'Report']);
      inStore(database, (store) => {
        addCoverage(store, 1, { type: 'ListView', listed: 1, retrieved: 1, analysed: 1, listing: 'ok', note: null });
      });
      expect(await workspace.impact('fixture', AMOUNT)).toMatchObject({
        mayMiss: false,
        notCovered: { readErrors: 0 },
      });
      inStore(database, (store) =>
        store.run(`UPDATE snapshot_analysis SET types = json_insert(types, '$[#]', 'ListView')`),
      );
      expect(await workspace.impact('fixture', AMOUNT)).toMatchObject({
        complete: false,
        mayMiss: true,
        notCovered: { partial: [], readErrors: 1 },
      });
      // No snapshot is known to hold a warning outside the logic tier about a type an answer covers (decision
      // records 0046 and 0068), so the row is written by hand. An email alert is analysed: every answer covers it.
      warn(['WorkflowAlert']);
      expect(await workspace.impact('fixture', AMOUNT)).toMatchObject({ mayMiss: true, notCovered: { readErrors: 2 } });
      // An answer covers what the analysis read of a type it reads in part too (decision record 0101).
      warn(['LightningComponentBundle']);
      expect(await workspace.impact('fixture', AMOUNT)).toMatchObject({ mayMiss: true, notCovered: { readErrors: 3 } });
    });

    it('counts a warning about the access of profiles or a version of a flow for --outgoing only where it walked such a component', async () => {
      const { database, workspace } = await setUp();
      const warnings = async (component: string, outgoing = false): Promise<number> =>
        (await workspace.impact('fixture', component, { outgoing })).notCovered.analysisWarnings;
      const asked: readonly (readonly [string, boolean])[] = [
        [AMOUNT, false],
        [AMOUNT, true],
        ['Profile:billing_clerk', true],
        ['PermissionSetGroup:billing_team', true],
        ['Flow:invoice_after_save', true],
      ];
      const before = await Promise.all(asked.map(([component, outgoing]) => warnings(component, outgoing)));
      const warn = (code: string, types: string[]): void => {
        inStore(database, (store) => {
          addIssue(store, 1, { severity: 'warning', code, message: 'm', componentKey: null, details: { types } });
        });
      };
      // A snapshot of an org whose profiles and permission sets hold only the access of their chunk (decision record
      // 0125). What refers to a field can miss a grant. What the field refers to cannot, and what a group holds can.
      warn('ACCESS_INCOMPLETE', ['PermissionSet', 'Profile']);
      const access = await Promise.all(asked.map(([component, outgoing]) => warnings(component, outgoing)));
      expect(access.map((count, at) => count - (before[at] ?? 0))).toEqual([1, 0, 1, 1, 0]);
      // A flow analysed as a version that may not be the one that runs counts in the same way: what the group holds
      // grants a flow.
      warn('FLOW_VERSION_UNKNOWN', ['Flow']);
      const flow = await Promise.all(asked.map(([component, outgoing]) => warnings(component, outgoing)));
      expect(flow.map((count, at) => count - (access[at] ?? 0))).toEqual([1, 0, 0, 1, 1]);
    });

    it('counts a warning about the access of profiles to flows only where the answer holds a flow it names, or for --outgoing a profile', async () => {
      const { database, workspace } = await setUp();
      const warnings = async (component: string, outgoing = false): Promise<number> =>
        (await workspace.impact('fixture', component, { outgoing })).notCovered.analysisWarnings;
      const asked: readonly (readonly [string, boolean])[] = [
        [AMOUNT, false],
        ['LightningComponentBundle:invoicebadge', false],
        ['Flow:invoice_after_save', false],
        ['Invoice_After_Save.Check_Result', false],
        ['Flow:invoice_object_name', false],
        [AMOUNT, true],
        ['Profile:billing_clerk', true],
        ['Flow:invoice_after_save', true],
      ];
      const before = await Promise.all(asked.map(([component, outgoing]) => warnings(component, outgoing)));
      /** How many more warnings each answer counts with a warning of these details. */
      const more = async (details: Record<string, unknown>): Promise<number[]> => {
        inStore(database, (store) => {
          addIssue(store, 1, {
            severity: 'warning',
            code: 'FLOW_ACCESS_UNKNOWN',
            message: 'm',
            componentKey: null,
            details: { types: ['Profile'], ...details },
          });
        });
        const after = await Promise.all(asked.map(([component, outgoing]) => warnings(component, outgoing)));
        inStore(database, (store) => {
          removeIssues(store, 1, ['FLOW_ACCESS_UNKNOWN']);
        });
        return after.map((count, at) => count - (before[at] ?? 0));
      };
      // Profiles that came back without the definition of a flow (decision record 0129). What refers to a component
      // can miss such a profile only where that flow is in the answer, also as the flow of an element that was asked
      // about, and what a component refers to only where it went through a profile. The flow reads the amount.
      expect(await more({ flows: ['Invoice_After_Save'], flowCount: 1 })).toEqual([1, 0, 1, 1, 0, 0, 1, 0]);
      expect(await more({ flows: ['Invoice_Object_Name'], flowCount: 1 })).toEqual([0, 0, 0, 0, 1, 0, 1, 0]);
      // A flow the answer does not hold counts nowhere but for --outgoing through a profile.
      expect(await more({ flows: ['Other_Flow'], flowCount: 1 })).toEqual([0, 0, 0, 0, 0, 0, 1, 0]);
      // Where the warning names only the first of its flows, any flow in the answer may be one of the others.
      expect(await more({ flows: ['Other_Flow'], flowCount: 2 })).toEqual([1, 0, 1, 1, 1, 0, 1, 0]);
    });

    it('may miss something when the snapshot holds an analysed type in part', async () => {
      const { database, workspace } = await setUp();
      // What an org leaves behind when it lists six fields more than it hands out.
      inStore(database, (store) => {
        const fields = readCoverage(store, 1).find((type) => type.type === 'CustomField');
        if (fields === undefined) throw new Error('The snapshot has no fields.');
        addCoverage(store, 1, { ...fields, listed: fields.listed + 6 });
        addCoverage(store, 1, { type: 'Report', listed: 9, retrieved: 2, analysed: 0, listing: 'failed', note: null });
      });
      const report = await workspace.impact('fixture', AMOUNT);
      expect(report).toMatchObject({ complete: false, mayMiss: true });
      expect(report.notCovered.partial).toEqual([
        { type: 'CustomField', listed: 68, retrieved: 62, listing: 'ok', readInPart: false },
      ]);
      // A type that is not analysed is named, in part or not. It is not something the answer claims to cover.
      expect(report.notCovered.notAnalysed).toContainEqual({
        type: 'Report',
        listed: 9,
        retrieved: 2,
        listing: 'failed',
        readInPart: false,
      });
    });

    it('answers what a component refers to, and names only the types that matter for that', async () => {
      const { workspace } = await setUp();
      const total = await workspace.impact('fixture', 'Invoice__c.Total__c', { outgoing: true });
      expect(total.direction).toBe('outgoing');
      expect(outline(total)).toEqual([
        [AMOUNT, 1, 'confirmed'],
        ['CustomField:invoice__c.tax_rate__c', 1, 'confirmed'],
      ]);
      expect(total.results[0]?.reference).toMatchObject({ from: 'CustomField:invoice__c.total__c', to: AMOUNT });
      // Both ends were analysed: what a field refers to does not depend on Apex. The one warning of the analysis
      // is about an element of a flow, which the walk does not go from, so the answer is complete (decision
      // record 0074).
      expect(total).toMatchObject({
        complete: true,
        mayMiss: false,
        notCovered: { notAnalysed: [], analysisWarnings: 0, notHeld: 0 },
      });
      // What a flow refers to is walked from its elements, so the warning of one of them counts. What refers to
      // the element does not lack a reference the element names.
      const element = 'Invoice_After_Save.Check_Result';
      expect((await workspace.impact('fixture', 'Invoice_After_Save', { outgoing: true })).notCovered).toMatchObject({
        analysisWarnings: 1,
      });
      expect((await workspace.impact('fixture', element, { outgoing: true })).notCovered).toMatchObject({
        analysisWarnings: 1,
      });
      // Only the four places of Apex that bear on every answer count (`says in every answer which types it does not
      // cover`).
      expect((await workspace.impact('fixture', element)).notCovered).toMatchObject({ analysisWarnings: 4 });
      // The names the path kept are `invoice` and `Amount__c`: what refers to a field of another name, in an
      // answer that holds no object, does not lack the reference either.
      const tax = await workspace.impact('fixture', 'Invoice__c.Tax_Rate__c');
      expect(tax.results.some((one) => one.key.startsWith('CustomObject:'))).toBe(false);
      expect(tax.notCovered).toMatchObject({ analysisWarnings: 4 });

      // What an object contains counts too: the type of custom metadata contains its fields and its records. Two
      // of its fields point at the objects of Salesforce that describe objects and fields, which no repository
      // holds. The records name two objects and a field through those fields, and three fields in a text. A record
      // or a field that points at a field of the type gives no result: both are of what was asked about. Of the
      // fields in a text, one is a formula, and what it reads is found behind it, as probable as the text.
      const settings = await workspace.impact('fixture', 'Billing_Rule__mdt', { outgoing: true });
      expect(settings.parts).toBe(12);
      expect(outline(settings)).toEqual([
        ['CustomField:account.credit_limit__c', 1, 'probable'],
        [AMOUNT, 1, 'confirmed'],
        ['CustomField:invoice__c.late_fee__c', 1, 'probable'],
        ['CustomField:invoice_line__c.quantity__c', 1, 'probable'],
        ['CustomObject:entitydefinition', 1, 'confirmed'],
        ['CustomObject:fielddefinition', 1, 'confirmed'],
        ['CustomObject:invoice__c', 1, 'confirmed'],
        ['CustomObject:invoice_line__c', 1, 'confirmed'],
        ['CustomField:billing_settings__c.grace_days__c', 2, 'probable'],
        ['CustomField:billing_settings__c.late_fee_percent__c', 2, 'probable'],
        ['CustomField:invoice__c.days_overdue__c', 2, 'probable'],
        ['CustomField:invoice__c.due_date__c', 3, 'probable'],
        ['CustomField:invoice__c.status__c', 3, 'probable'],
      ]);
      expect(settings).toMatchObject({
        complete: false,
        notCovered: { notAnalysed: [], notHeld: 2 },
      });

      // A standard field has no file in a repository. What it refers to is not known, and neither is what a
      // result refers to that the snapshot does not hold.
      const standard = await workspace.impact('fixture', 'User.Department', { outgoing: true });
      expect(standard).toMatchObject({
        component: { name: null, file: null },
        results: [],
        complete: false,
        mayMiss: false,
        notCovered: { notAnalysed: [], notHeld: 1 },
      });
      const account = await workspace.impact('fixture', 'Account', { outgoing: true });
      expect(account.results.filter((result) => result.name === null).map((result) => result.key)).toEqual([
        'CustomObject:contact',
      ]);
      expect(account).toMatchObject({ complete: false, notCovered: { notHeld: 1 } });
      // What refers to a component is asked of the components that are held, so this never counts there.
      expect((await workspace.impact('fixture', 'User.Department')).notCovered.notHeld).toBe(0);

      // A rule that reads a custom permission and a record of custom metadata: what the permission refers to is not
      // known. The record refers to its type and to the field it gives a value.
      const rule = await workspace.impact('fixture', 'Invoice__c.Large_Amount_Needs_Permission', { outgoing: true });
      expect([...new Set(rule.results.map((result) => result.type))].sort()).toEqual([
        'CustomField',
        'CustomMetadata',
        'CustomObject',
        'CustomPermission',
      ]);
      expect(rule.notCovered.notAnalysed.map((gap) => gap.type)).toEqual(['CustomPermission']);
      expect(rule).toMatchObject({ complete: false, mayMiss: false });

      // A class is analysed: the answer holds the objects its members use as a type, and the fields, the constants
      // and the records its code reads, writes and queries (decision records 0084, 0087 and 0088). No type of the
      // answer is one the analysis does not read (decision record 0101). The standard object it names has no file.
      const apex = await workspace.impact('fixture', 'InvoiceService', { outgoing: true });
      expect(apex).toMatchObject({
        complete: false,
        mayMiss: false,
        component: { key: 'ApexClass:invoiceservice' },
        notCovered: { notAnalysed: [], notHeld: 1 },
      });
      expect(apex.results.map((result) => `${result.key} ${result.reference.from}`)).toEqual([
        'ApexClass:invoiceconstants#var:status_draft ApexClass:invoiceservice#method:createdraft(account,decimal)',
        'ApexClass:invoiceconstants#var:status_paid ApexClass:invoiceservice#method:markpaid(id)',
        'CustomField:account.credit_limit__c ApexClass:invoiceservice#method:createdraft(account,decimal)',
        'CustomField:account.risk_score__c ApexClass:invoiceservice#method:createdraft(account,decimal)',
        'CustomField:account.tier__c ApexClass:invoiceservice#method:countbytier(string)',
        'CustomField:invoice__c.account__c ApexClass:invoiceservice#method:countbytier(string)',
        'CustomField:invoice__c.amount__c ApexClass:invoiceservice#method:createdraft(account,decimal)',
        'CustomField:invoice__c.due_date__c ApexClass:invoiceservice#method:openinvoices(id)',
        'CustomField:invoice__c.name ApexClass:invoiceservice#method:openinvoices(id)',
        'CustomField:invoice__c.paid_date__c ApexClass:invoiceservice#method:markpaid(id)',
        'CustomField:invoice__c.status__c ApexClass:invoiceservice#method:createdraft(account,decimal)',
        'CustomField:invoice__c.tax_rate__c ApexClass:invoiceservice#method:raisetax(set<id>,decimal)',
        'CustomField:invoice__c.total__c ApexClass:invoiceservice#method:totaldue(list<invoice__c>)',
        'CustomField:invoice_line__c.invoice__c ApexClass:invoiceservice#method:openinvoices(id)',
        'CustomField:invoice_line__c.is_billable__c ApexClass:invoiceservice#method:openinvoices(id)',
        'CustomField:invoice_line__c.quantity__c ApexClass:invoiceservice#method:openinvoices(id)',
        'CustomField:invoice_line__c.unit_price__c ApexClass:invoiceservice#method:openinvoices(id)',
        'CustomObject:account ApexClass:invoiceservice#method:createdraft(account,decimal)',
        'CustomObject:invoice__c ApexClass:invoiceservice#method:countbytier(string)',
        'CustomObject:invoice_line__c ApexClass:invoiceservice#method:openinvoices(id)',
      ]);
    });

    it('goes on through an object that names the page of one of its actions, in both directions', async () => {
      // An object refers to the page that overrides one of its actions (decision record 0070), and an answer
      // goes on from an object as from any component it finds. So what refers to the object is found behind the
      // page, each by the reference that leads one step nearer.
      const workspace = await invoicePage();
      const page = await workspace.impact('work', 'Invoice_Record_Page');
      expect(outline(page)).toEqual([
        ['CustomObject:invoice__c', 1, 'confirmed'],
        ['CustomField:payment__c.invoice__c', 2, 'confirmed'],
        ['ValidationRule:payment__c.needs_invoice', 3, 'confirmed'],
      ]);
      expect(page.results.map((result) => [result.reference.from, result.reference.to])).toEqual([
        ['CustomObject:invoice__c', 'FlexiPage:invoice_record_page'],
        ['CustomField:payment__c.invoice__c', 'CustomObject:invoice__c'],
        ['ValidationRule:payment__c.needs_invoice', 'CustomField:payment__c.invoice__c'],
      ]);
      expect(page.notCovered.notAnalysed.map((gap) => gap.type)).toEqual(['FlexiPage']);

      // The other way round, what reaches the object reaches the page. A page is not analysed, so what it refers
      // to is not known, and the answer is not complete. Nothing of what the answer covers is missing.
      const lookup = await workspace.impact('work', 'Payment__c.Invoice__c', { outgoing: true });
      expect(outline(lookup)).toEqual([
        ['CustomObject:invoice__c', 1, 'confirmed'],
        ['FlexiPage:invoice_record_page', 2, 'confirmed'],
      ]);
      expect(lookup).toMatchObject({
        complete: false,
        mayMiss: false,
        notCovered: { ...NOTHING, notAnalysed: [{ type: 'FlexiPage' }] },
      });

      // Without the override the object refers to nothing. Nothing is found behind the page, and what the
      // lookup refers to ends at the object: that answer is complete, though the snapshot holds the page.
      const plain = await invoicePage({ overridden: false });
      expect((await plain.impact('work', 'Invoice_Record_Page')).results).toEqual([]);
      const ends = await plain.impact('work', 'Payment__c.Invoice__c', { outgoing: true });
      expect(outline(ends)).toEqual([['CustomObject:invoice__c', 1, 'confirmed']]);
      expect(ends).toMatchObject({ complete: true, mayMiss: false, notCovered: NOTHING });
    });

    it('goes from a class to the Visualforce component it controls and on to the email template that holds it', async () => {
      // A Visualforce component refers to its controller, as a page does, and a Visualforce email template to the
      // component it holds as a tag (decision records 0163 and 0198). So an answer about the class holds both.
      const root = temp.next();
      const main = join(root, 'force-app', 'main', 'default');
      for (const folder of ['classes', 'components', join('email', 'Billing')]) {
        mkdirSync(join(main, folder), { recursive: true });
      }
      writeFileSync(join(root, 'orglens.toml'), 'schema_version = 1\n[sources.work]\nkind = "git"\n');
      writeFileSync(join(root, 'sfdx-project.json'), '{ "packageDirectories": [{ "path": "force-app" }] }\n');
      writeFileSync(
        join(main, 'classes', 'Keeper.cls'),
        'public class Keeper {\n    public String glow { get; set; }\n}\n',
      );
      writeFileSync(
        join(main, 'classes', 'Keeper.cls-meta.xml'),
        xml('ApexClass', '    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n'),
      );
      writeFileSync(
        join(main, 'components', 'Lamp.component'),
        '<apex:component controller="Keeper" access="global">\n    <p>{!glow}</p>\n</apex:component>\n',
      );
      writeFileSync(
        join(main, 'components', 'Lamp.component-meta.xml'),
        xml('ApexComponent', '    <apiVersion>65.0</apiVersion>\n    <label>Lamp</label>\n'),
      );
      writeFileSync(
        join(main, 'email', 'Billing.emailFolder-meta.xml'),
        xml('EmailFolder', '    <accessType>Public</accessType>\n    <name>Billing</name>\n'),
      );
      writeFileSync(
        join(main, 'email', 'Billing', 'Lamp_Note.email'),
        '<messaging:emailTemplate subject="A note" recipientType="Contact">\n    <messaging:htmlEmailBody>\n        <c:Lamp/>\n    </messaging:htmlEmailBody>\n</messaging:emailTemplate>\n',
      );
      writeFileSync(
        join(main, 'email', 'Billing', 'Lamp_Note.email-meta.xml'),
        xml(
          'EmailTemplate',
          '    <apiVersion>65.0</apiVersion>\n    <available>true</available>\n    <encodingKey>UTF-8</encodingKey>\n    <name>Lamp Note</name>\n    <subject>A note</subject>\n    <type>visualforce</type>\n',
        ),
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('work');
      const keeper = await workspace.impact('work', 'Keeper');
      expect(outline(keeper)).toEqual([
        ['ApexComponent:lamp', 1, 'confirmed'],
        ['EmailTemplate:billing/lamp_note', 2, 'confirmed'],
      ]);
      expect(keeper.results.map((result) => [result.reference.from, result.reference.to])).toEqual([
        ['ApexComponent:lamp', 'ApexClass:keeper'],
        ['EmailTemplate:billing/lamp_note', 'ApexComponent:lamp'],
      ]);
      // The other way round, from the template through the component to the class, beside the object of the recipient.
      // What is not read of the component can name a class, so the answer names the type as read in part.
      const note = await workspace.impact('work', 'Billing/Lamp_Note', { outgoing: true });
      expect(outline(note)).toEqual([
        ['ApexComponent:lamp', 1, 'confirmed'],
        ['CustomObject:contact', 1, 'confirmed'],
        ['ApexClass:keeper', 2, 'confirmed'],
      ]);
      expect(note.notCovered.notAnalysed).toContainEqual(
        expect.objectContaining({ type: 'ApexComponent', readInPart: true }),
      );
    });

    it('goes from an external credential to its named credential and to the method that calls through it', async () => {
      // A named credential refers to the external credential it signs in with, and the address of a request of
      // Apex to the named credential it names, which is `probable` as every name in a text (decision record 0097).
      const { workspace } = await setUp();
      const SEND = 'ApexClass:invoicecalloutservice#method:send(invoice__c)';
      const external = await workspace.impact('fixture', 'Billing_Gateway_Auth');
      // The class of the method is found beside it, by its reference (decision record 0098).
      const CALLOUTS = 'ApexClass:invoicecalloutservice';
      expect(outline(external)).toEqual([
        ['NamedCredential:billing_gateway', 1, 'confirmed'],
        [CALLOUTS, 2, 'probable'],
        [SEND, 2, 'probable'],
      ]);
      expect(outline(await workspace.impact('fixture', 'Billing_Gateway'))).toEqual([
        [CALLOUTS, 1, 'probable'],
        [SEND, 1, 'probable'],
      ]);
      const sure = await workspace.impact('fixture', 'Billing_Gateway', { minConfidence: 'confirmed' });
      expect(sure.results).toEqual([]);
      // The other way round: the named credential is read, and nothing of the external credential is.
      const out = await workspace.impact('fixture', 'Billing_Gateway', { outgoing: true });
      expect(outline(out)).toEqual([['ExternalCredential:billing_gateway_auth', 1, 'confirmed']]);
      expect(out.notCovered.notAnalysed.map((gap) => gap.type)).toEqual(['ExternalCredential']);
    });

    it('counts an address of a request that is not known for an answer that holds a named credential, and for no other', async () => {
      const { project, workspace } = await setUp(0);
      await workspace.snapshot('fixture');
      const warnings = async (component: string): Promise<number> =>
        (await workspace.impact('fixture', component)).notCovered.analysisWarnings;
      const before = [
        await warnings(AMOUNT),
        await warnings('Billing_Gateway'),
        await warnings('Billing_Gateway_Auth'),
      ];
      // The method now takes the address from a field of the record: what it holds is not known.
      const file = join(project, 'force-app/main/default/classes/InvoiceCalloutService.cls');
      const code = readFileSync(file, 'utf8');
      expect(code).toContain("'callout:Billing_Gateway/invoices'");
      writeFileSync(file, code.replace("'callout:Billing_Gateway/invoices'", 'invoice.External_Id__c'));
      const taken = await workspace.snapshot('fixture');
      expect([taken.snapshot.status, taken.analysis?.complete]).toEqual(['complete', true]);
      // Nothing is known to call through the named credential any more, and the answer says that a call may be
      // missing. So does the answer about the external credential, which holds the named credential.
      const named = await workspace.impact('fixture', 'Billing_Gateway');
      expect(named.results).toEqual([]);
      expect(named.notCovered.analysisWarnings).toBe((before[1] ?? 0) + 1);
      expect(await warnings('Billing_Gateway_Auth')).toBe((before[2] ?? 0) + 1);
      // An address names no field: the answer about one counts what it counted.
      expect(await warnings(AMOUNT)).toBe(before[0]);
    });

    it('names a sharing reason where its object is of the answer, or once another type stays', async () => {
      // A sharing reason names its object (decision record 0073). Without the page, it is the only type that is
      // not analysed, and it cannot refer to the lookup.
      const types = (report: ImpactReport): string[] => report.notCovered.notAnalysed.map((gap) => gap.type);
      const alone = await invoicePage({ overridden: false, page: false, reason: true });
      const lookup = await alone.impact('work', 'Payment__c.Invoice__c');
      expect(outline(lookup)).toEqual([['ValidationRule:payment__c.needs_invoice', 1, 'confirmed']]);
      expect(lookup).toMatchObject({ complete: true, notCovered: NOTHING });
      expect(types(await alone.impact('work', 'Invoice__c'))).toEqual(['SharingReason']);
      // The page is not analysed and may refer to the lookup. The object, which is analysed and no result, refers
      // to the page, and so may the reason through the object.
      const paged = await invoicePage({ reason: true });
      expect(types(await paged.impact('work', 'Payment__c.Invoice__c'))).toEqual(['FlexiPage', 'SharingReason']);
    });

    it('takes a depth and a least confidence, and reports both', async () => {
      const { workspace } = await setUp();
      const near = await workspace.impact('fixture', 'Invoice_Line__c.Quantity__c', { depth: 2 });
      expect(near).toMatchObject({ depth: 2, beyondDepth: true });
      expect(Math.max(...near.results.map((result) => result.depth))).toBe(2);
      const all = await workspace.impact('fixture', 'Invoice_Line__c.Quantity__c', { depth: 5 });
      expect(all).toMatchObject({ depth: 5, beyondDepth: false });
      // A formula field and an element of a flow are reached at the third step, five methods that read or query the
      // formula field at the fourth, two of them in a text, with the four classes and the inner class they are of,
      // and a method that calls one of them at the fifth, whose class is found already.
      expect(all.results.filter((result) => result.depth === 3).map((result) => result.key)).toEqual([
        'CustomField:invoice__c.grand_total__c',
        'Flow:invoice_recalculate#element:compare_totals',
      ]);
      expect(all.results.filter((result) => result.depth === 4).map((result) => result.key)).toEqual([
        'ApexClass:invoicebatch',
        'ApexClass:invoicebatch#inner:result',
        'ApexClass:invoicebatch#inner:result/method:add(invoice__c)',
        'ApexClass:invoicebatch#method:start(database.batchablecontext)',
        'ApexClass:invoicecalloutservice',
        'ApexClass:invoicecalloutservice#method:send(invoice__c)',
        'ApexClass:invoicequeries',
        'ApexClass:invoicequeries#method:countabove(decimal)',
        'ApexClass:invoiceselector',
        'ApexClass:invoiceselector#method:aboveamount(decimal)',
      ]);
      expect(all.results.filter((result) => result.depth === 5).map((result) => result.key)).toEqual([
        'ApexClass:invoicebatch#method:execute(database.batchablecontext,list<invoice__c>)',
      ]);
      expect(all.results).toHaveLength(near.results.length + 13);
      expect(await workspace.impact('fixture', 'Invoice_Line__c.Quantity__c', { depth: 4 })).toMatchObject({
        beyondDepth: true,
      });
      // A record of custom metadata names the field in a text, which is probable, and so do the two methods that
      // query the formula field in a text, and the method whose query names the formula field that a record of
      // custom metadata holds (decision record 0171). Every other reference to it, or to what refers to it, is
      // confirmed, so the strictest question gives the same answer without them.
      const strict = await workspace.impact('fixture', 'Invoice_Line__c.Quantity__c', { minConfidence: 'confirmed' });
      expect(strict.minConfidence).toBe('confirmed');
      const record = 'CustomMetadata:billing_rule.line_quantity';
      // The two methods, and their classes, which are found beside them.
      const inTexts = [
        'ApexClass:invoicequeries',
        'ApexClass:invoicequeries#method:countabove(decimal)',
        'ApexClass:invoiceselector',
        'ApexClass:invoiceselector#method:aboveamount(decimal)',
      ];
      // The method of decision record 0171, and its class.
      const ofRecords = ['ApexClass:billingrulerows', 'ApexClass:billingrulerows#method:rowsbyrule()'];
      expect(
        outline(all).filter(([key]) => key === record || inTexts.includes(key) || ofRecords.includes(key)),
      ).toEqual([
        [record, 1, 'probable'],
        ...ofRecords.map((key) => [key, 2, 'probable']),
        ...inTexts.map((key) => [key, 4, 'probable']),
      ]);
      expect(outline(strict)).toEqual(
        outline(all).filter(([key]) => key !== record && !inTexts.includes(key) && !ofRecords.includes(key)),
      );

      for (const depth of [0, -1, 1.5, Number.NaN]) {
        expect(await failure(() => workspace.impact('fixture', AMOUNT, { depth }))).toMatchObject({
          code: 'INTERNAL',
          message: 'The depth of an impact question is a whole number from 1.',
        });
      }
      expect(
        await failure(() => workspace.impact('fixture', AMOUNT, { minConfidence: 'certain' as ConfidenceTier })),
      ).toMatchObject({ code: 'INTERNAL' });
    });

    it('takes a limit, keeps the first results with their chains, and says how many it left out', async () => {
      const { workspace } = await setUp();
      const all = await workspace.impact('fixture', AMOUNT);
      expect(all).toMatchObject({ limit: null, beyondLimit: 0 });
      // The first results by depth and then by key, as the answer sorts them. The nearer end of each is of the depth
      // before, so each chain is whole. What the answer does not cover is of every result the walk found, and a limit
      // is no miss (decision record 0111).
      const first = await workspace.impact('fixture', AMOUNT, { limit: 10 });
      // The tenth is a class found beside its method, which it is listed with, and which is the eleventh: the answer
      // lists the method too, so that every reference of the answer starts at a result of it.
      expect(all.results.slice(9, 11).map((result) => [result.key, result.reference.from])).toEqual([
        ['ApexClass:invoicearchive', 'ApexClass:invoicearchive#method:archive(set<id>)'],
        ['ApexClass:invoicearchive#method:archive(set<id>)', 'ApexClass:invoicearchive#method:archive(set<id>)'],
      ]);
      expect(first).toMatchObject({ limit: 10, beyondLimit: all.results.length - 11, complete: false, mayMiss: false });
      expect(first.results).toEqual(all.results.slice(0, 11));
      expect((await workspace.impact('fixture', AMOUNT, { limit: 11 })).results).toEqual(all.results.slice(0, 11));
      // The first result alone is a class too: the answer to a limit of one lists it with its method.
      const one = await workspace.impact('fixture', AMOUNT, { limit: 1 });
      expect(one.results.map((result) => result.key)).toEqual([
        'ApexClass:accountinvoices',
        'ApexClass:accountinvoices#method:goldtotal(account)',
      ]);
      expect(one.beyondLimit).toBe(all.results.length - 2);
      for (const result of first.results) expect(chainOf(first.results, result)).toHaveLength(result.depth);
      expect(first.notCovered).toEqual(all.notCovered);
      // For what a component refers to, the same: the first results, and what names nothing of the whole walk.
      const pay = await workspace.impact('fixture', 'InvoiceController.pay', { outgoing: true });
      const payFirst = await workspace.impact('fixture', 'InvoiceController.pay', { outgoing: true, limit: 2 });
      expect(payFirst).toMatchObject({ limit: 2, beyondLimit: pay.results.length - 2, complete: false });
      expect(payFirst.results).toEqual(pay.results.slice(0, 2));
      expect([payFirst.unresolved, payFirst.notCovered]).toEqual([pay.unresolved, pay.notCovered]);
      // A limit beyond the last result changes nothing but itself.
      const wide = await workspace.impact('fixture', AMOUNT, { limit: all.results.length });
      expect({ ...wide, limit: null }).toEqual(all);
      // The test classes are those the answer lists.
      const listed = await workspace.impact('fixture', AMOUNT, { limit: 2 });
      expect([listed.results.length, listed.testClasses, all.testClasses > 0]).toEqual([2, 0, true]);
      // What is reached through a call is marked in the answer, and the limit does not change the mark.
      const marked = all.results.filter((result) => result.viaCalls).map((result) => result.key);
      expect(marked.length).toBeGreaterThan(0);
      const deep = await workspace.impact('fixture', AMOUNT, { limit: all.results.length - 1 });
      expect(deep.results.filter((result) => result.viaCalls).map((result) => result.key)).toEqual(
        marked.filter((key) => deep.results.some((result) => result.key === key)),
      );

      for (const limit of [0, -1, 1.5, Number.NaN]) {
        expect(await failure(() => workspace.impact('fixture', AMOUNT, { limit }))).toMatchObject({
          code: 'INTERNAL',
          message: 'The limit of an impact question is a whole number from 1.',
        });
      }
    });

    it('lists a class, a constructor or an inner class with the part whose reference it holds, also past a limit', async () => {
      // An initialiser brings the constructors of its class, and a member brings every class around it, each with the
      // reference of that part, which sorts after it (decision record 0111).
      const root = temp.next();
      const app = join(root, 'project', 'force-app', 'main', 'default');
      const xml = (type: string, body: string): string =>
        `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;
      mkdirSync(join(app, 'objects', 'Thing__c', 'fields'), { recursive: true });
      mkdirSync(join(app, 'classes'));
      writeFileSync(
        join(root, 'project', 'sfdx-project.json'),
        '{ "packageDirectories": [{ "path": "force-app" }] }\n',
      );
      writeFileSync(
        join(app, 'objects', 'Thing__c', 'Thing__c.object-meta.xml'),
        xml('CustomObject', '    <label>Thing</label>\n'),
      );
      writeFileSync(
        join(app, 'objects', 'Thing__c', 'fields', 'A__c.field-meta.xml'),
        xml('CustomField', '    <fullName>A__c</fullName>\n    <type>Number</type>\n'),
      );
      const apexClass = (name: string, lines: string[]): void => {
        writeFileSync(join(app, 'classes', `${name}.cls`), `${lines.join('\n')}\n`);
        writeFileSync(
          join(app, 'classes', `${name}.cls-meta.xml`),
          xml('ApexClass', '    <apiVersion>62.0</apiVersion>\n    <status>Active</status>\n'),
        );
      };
      apexClass('Holder', [
        'public class Holder {',
        '    private Decimal seen;',
        '    { seen = new Thing__c().A__c; }',
        '    public Holder() { }',
        '    public Holder(Integer n) { }',
        '}',
      ]);
      apexClass('Outer', [
        'public class Outer {',
        '    public class Inner {',
        '        public Decimal m(Thing__c t) { return t.A__c; }',
        '    }',
        '}',
      ]);
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.small]\nkind = "git"\nrepo = "project"\n',
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('small');
      const listed = async (limit?: number): Promise<[string[], number]> => {
        const report = await workspace.impact('small', 'Thing__c.A__c', limit === undefined ? {} : { limit });
        return [report.results.map((result) => `${result.key} ${result.reference.from}`), report.beyondLimit];
      };
      const init = 'ApexClass:holder#init:instance';
      const m = 'ApexClass:outer#inner:inner/method:m(thing__c)';
      expect(await listed()).toEqual([
        [
          `ApexClass:holder ${init}`,
          `ApexClass:holder#ctor:() ${init}`,
          `ApexClass:holder#ctor:(integer) ${init}`,
          `${init} ${init}`,
          `ApexClass:outer ${m}`,
          `ApexClass:outer#inner:inner ${m}`,
          `${m} ${m}`,
        ],
        0,
      ]);
      // A constructor brings the initialiser past the other constructor, which is left out.
      expect(await listed(2)).toEqual([
        [`ApexClass:holder ${init}`, `ApexClass:holder#ctor:() ${init}`, `${init} ${init}`],
        4,
      ]);
      // The outer class brings the method of its inner class, and the inner class, which sorts before it, is left out.
      expect(await listed(5)).toEqual([
        [
          `ApexClass:holder ${init}`,
          `ApexClass:holder#ctor:() ${init}`,
          `ApexClass:holder#ctor:(integer) ${init}`,
          `${init} ${init}`,
          `ApexClass:outer ${m}`,
          `${m} ${m}`,
        ],
        1,
      ]);
    });

    it('is not complete where a limit leaves a result out, and is where it leaves none out', async () => {
      const workspace = await invoicePage({ overridden: false, page: false });
      const report = await workspace.impact('work', 'Invoice__c');
      expect([outline(report), report.complete]).toEqual([
        [
          ['CustomField:payment__c.invoice__c', 1, 'confirmed'],
          ['ValidationRule:payment__c.needs_invoice', 2, 'confirmed'],
        ],
        true,
      ]);
      expect(await workspace.impact('work', 'Invoice__c', { limit: 1 })).toMatchObject({
        results: [{ key: 'CustomField:payment__c.invoice__c' }],
        limit: 1,
        beyondLimit: 1,
        complete: false,
        mayMiss: false,
      });
      expect(await workspace.impact('work', 'Invoice__c', { limit: 2 })).toMatchObject({
        limit: 2,
        beyondLimit: 0,
        complete: true,
      });
    });

    it('has no component of a package in a snapshot of a repository, which has no listing', async () => {
      // Decision record 0076. `--packages` changes nothing, in either direction.
      const { workspace } = await setUp();
      for (const outgoing of [false, true]) {
        const answer = await workspace.impact('fixture', AMOUNT, { outgoing });
        expect(await workspace.impact('fixture', AMOUNT, { outgoing, packages: true })).toEqual(answer);
        expect(answer.packagesLeftOut).toBe(0);
        expect([answer.component, ...answer.results].filter((one) => one.package !== null)).toEqual([]);
      }
    });

    it('asks the latest snapshot, or the one that is named', async () => {
      const { project, workspace } = await setUp();
      rmSync(join(project, OBJECTS, 'Invoice__c', 'fields', 'Late_Fee__c.field-meta.xml'));
      await workspace.snapshot('fixture');
      const latest = await workspace.impact('fixture', AMOUNT);
      const first = await workspace.impact('fixture', AMOUNT, { snapshot: 1 });
      expect([latest.snapshot.id, latest.results.length]).toEqual([2, 102]);
      expect([first.snapshot.id, first.results.length]).toEqual([1, 106]);
      // The field is known to the first snapshot only.
      expect((await workspace.impact('fixture', 'Invoice__c.Late_Fee__c', { snapshot: 1 })).component.key).toBe(
        'CustomField:invoice__c.late_fee__c',
      );
      expect(await failure(() => workspace.impact('fixture', 'Invoice__c.Late_Fee__c'))).toMatchObject({
        code: 'COMPONENT_NOT_FOUND',
        details: { component: 'Invoice__c.Late_Fee__c', snapshot: 2 },
      });
    });

    it('refuses a name that fits no component, or several', async () => {
      const { project, workspace } = await setUp(0);
      // A rule with the name of a field.
      cpSync(
        join(project, OBJECTS, 'Invoice__c', 'validationRules', 'Locked_When_Paid.validationRule-meta.xml'),
        join(project, OBJECTS, 'Invoice__c', 'validationRules', 'Amount__c.validationRule-meta.xml'),
      );
      await workspace.snapshot('fixture');
      expect(await failure(() => workspace.impact('fixture', 'Invoice__c.Amount__c'))).toEqual({
        code: 'COMPONENT_AMBIGUOUS',
        message: `"Invoice__c.Amount__c" names 2 components: ${AMOUNT}, ValidationRule:invoice__c.amount__c.`,
        hint: 'Name the one you mean by its type and its name, or by its key: CustomField:Invoice__c.Amount__c, ValidationRule:Invoice__c.Amount__c.',
        details: {
          component: 'Invoice__c.Amount__c',
          snapshot: 1,
          candidates: [AMOUNT, 'ValidationRule:invoice__c.amount__c'],
        },
      });
      expect((await workspace.impact('fixture', 'ValidationRule:Invoice__c.Amount__c')).component.type).toBe(
        'ValidationRule',
      );
      expect(await failure(() => workspace.impact('fixture', 'Invoice__c.Nope__c'))).toEqual({
        code: 'COMPONENT_NOT_FOUND',
        message: 'The snapshot knows no component "Invoice__c.Nope__c".',
        hint: 'Name a component by its name, such as Account.Industry or InvoicePricing.round, or by its type and name, such as CustomField:Account.Industry.',
        details: { component: 'Invoice__c.Nope__c', snapshot: 1 },
      });
    });

    it('takes the name of an object for the object, and names the file of its workflow rules, which has it too', async () => {
      // A file of workflow rules is a component with the name of its object, on every org with workflow rules, and so
      // is the tab of an object. The name alone means the object, and the answer names the others (decision record
      // 0064).
      const { workspace } = await setUp();
      const named = await workspace.impact('fixture', 'Invoice__c');
      expect(named).toMatchObject({
        component: { key: 'CustomObject:invoice__c' },
        sameName: ['CustomTab:invoice__c', 'Workflow:invoice__c'],
      });
      // Asked for by its type or by its key, the object is the same answer, and nothing else is named.
      const { sameName, ...rest } = named;
      for (const asked of ['CustomObject:Invoice__c', 'CustomObject:invoice__c']) {
        expect(await workspace.impact('fixture', asked)).toEqual({ ...rest, sameName: [] });
      }
      expect(sameName).toEqual(['CustomTab:invoice__c', 'Workflow:invoice__c']);
      expect(await workspace.impact('fixture', 'Workflow:Invoice__c')).toMatchObject({
        component: { key: 'Workflow:invoice__c', type: 'Workflow' },
        sameName: [],
      });
      // A name that fits one component names nothing else.
      expect((await workspace.impact('fixture', 'Invoice_Line__c.Quantity__c')).sameName).toEqual([]);
    });

    it('answers for a file of workflow rules with its rules and actions, which it contains', async () => {
      // The rules and actions of a file are parts of it (decision record 0063). What refers to one of them refers
      // to the file, what one of them refers to is what the file refers to, and they are no result of each other.
      const { workspace } = await setUp();
      const incoming = await workspace.impact('fixture', 'Workflow:Invoice__c');
      expect(incoming.parts).toBe(8);
      // The flow is found beside its element (decision record 0066).
      expect(outline(incoming)).toEqual([
        ['Flow:invoice_after_save', 1, 'confirmed'],
        ['Flow:invoice_after_save#element:send_overdue_alert', 1, 'confirmed'],
        ['Flow:invoice_ledger_notice', 1, 'confirmed'],
        ['Flow:invoice_ledger_notice#element:tell_the_ledger', 1, 'confirmed'],
      ]);
      // One flow starts the alert of the file, and the other sends its outbound message (decision record 0164).
      for (const result of incoming.results) {
        expect(result.reference).toMatchObject(
          result.key.startsWith('Flow:invoice_ledger_notice')
            ? {
                from: 'Flow:invoice_ledger_notice#element:tell_the_ledger',
                to: 'WorkflowOutboundMessage:invoice__c.notify_ledger',
              }
            : {
                from: 'Flow:invoice_after_save#element:send_overdue_alert',
                to: 'WorkflowAlert:invoice__c.invoice_overdue_alert',
              },
        );
      }

      const outgoing = await workspace.impact('fixture', 'Workflow:Invoice__c', { outgoing: true });
      expect(outgoing.parts).toBe(8);
      const RULE = 'WorkflowRule:invoice__c.stamp_code_when_paid';
      const STAMP = 'WorkflowFieldUpdate:invoice__c.stamp_legacy_code';
      const ALERT = 'WorkflowAlert:invoice__c.invoice_overdue_alert';
      const MESSAGE = 'WorkflowOutboundMessage:invoice__c.notify_ledger';
      expect(
        outgoing.results
          .filter((result) => result.depth === 1)
          .map((result) => [result.key, result.reference.kind, result.reference.from]),
      ).toEqual([
        ['CustomField:account.is_key_account__c', 'reads', RULE],
        ['CustomField:account.name', 'reads', STAMP],
        ['CustomField:billing_settings__c.grace_days__c', 'reads', RULE],
        ['CustomField:invoice__c.account__c', 'reads', STAMP],
        [AMOUNT, 'reads', MESSAGE],
        ['CustomField:invoice__c.approver__c', 'reads', ALERT],
        ['CustomField:invoice__c.billing_contact__c', 'reads', ALERT],
        ['CustomField:invoice__c.due_date__c', 'reads', MESSAGE],
        ['CustomField:invoice__c.legacy_code__c', 'writes', STAMP],
        ['CustomField:invoice__c.paid_date__c', 'reads', RULE],
        ['CustomField:invoice__c.status__c', 'reads', STAMP],
        ['CustomField:invoice__c.sub_status__c', 'writes', 'WorkflowFieldUpdate:invoice__c.set_sub_status_reminder'],
        ['EmailTemplate:billing/invoice_overdue', 'references', ALERT],
      ]);
      expect(outgoing.results.filter((result) => result.type.startsWith('Workflow'))).toEqual([]);
      // The email template is analysed, and the walk goes on from it to the fields it names. Eight of the fields
      // and objects the walk reaches are provided by Salesforce, and the snapshot does not hold them.
      expect(outgoing).toMatchObject({ complete: false, notCovered: { notAnalysed: [], notHeld: 8 } });
    });

    it('refuses a snapshot that was never analysed, and says how to analyse it', async () => {
      const { database, workspace } = await setUp();
      // A snapshot as a version before the analysis left it: finished, and without an analysis.
      const old = inStore(database, (store) =>
        insertSnapshot(store, {
          sourceId: ensureSource(store, { name: 'fixture', kind: 'git', createdAt: T0 }),
          status: 'complete',
          startedAt: T0,
          finishedAt: T0,
          engineVersion: '0.0.0',
          orgId: null,
          gitCommit: null,
        }),
      );
      const expected = {
        code: 'SNAPSHOT_NOT_ANALYSED',
        message: `Snapshot ${String(old)} of the source "fixture" was not analysed, so nothing is known about what refers to what in it.`,
        hint: `Analyse it with: orglens analyse fixture --snapshot ${String(old)}`,
        details: { source: 'fixture', snapshot: old },
      };
      // It is the latest snapshot of the source, and the one that is named.
      expect(await failure(() => workspace.impact('fixture', AMOUNT))).toEqual(expected);
      expect(await failure(() => workspace.impact('fixture', AMOUNT, { snapshot: old }))).toEqual(expected);
      expect((await workspace.impact('fixture', AMOUNT, { snapshot: 1 })).results).toHaveLength(106);
    });

    it('refuses a source without a snapshot, and a snapshot that has not ended or was given up', async () => {
      const { database, workspace } = await setUp(0);
      // No database yet, and a database without a snapshot of the source.
      const none = { code: 'SNAPSHOT_NOT_FOUND', message: 'There is no snapshot of the source "fixture" yet.' };
      expect(await failure(() => workspace.impact('fixture', AMOUNT))).toMatchObject(none);
      expect(await failure(() => workspace.impact('nope', AMOUNT))).toMatchObject({ code: 'SOURCE_NOT_FOUND' });
      await workspace.snapshot('fixture');
      expect(await failure(() => workspace.impact('prod', AMOUNT))).toMatchObject({
        code: 'SNAPSHOT_NOT_FOUND',
        message: 'There is no snapshot of the source "prod" yet.',
      });
      expect(await failure(() => workspace.impact('fixture', AMOUNT, { snapshot: 7 }))).toMatchObject({
        code: 'SNAPSHOT_NOT_FOUND',
        message: 'The source "fixture" has no snapshot 7.',
      });

      const [running, givenUp] = inStore(database, (store) => {
        const sourceId = ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0 });
        return (['running', 'failed'] as const).map((status) =>
          insertSnapshot(store, {
            sourceId,
            status,
            startedAt: T0,
            finishedAt: null,
            engineVersion: '0.0.0',
            apiVersion: '66.0',
            orgId: null,
            gitCommit: null,
          }),
        );
      });
      expect(await failure(() => workspace.impact('prod', AMOUNT, { snapshot: running }))).toEqual({
        code: 'SNAPSHOT_NOT_FOUND',
        message: `Snapshot ${String(running)} of the source "prod" has not ended, so nothing can be asked of it.`,
        hint: 'It is continued and then analysed by: orglens snapshot prod',
        details: { source: 'prod', snapshot: running, status: 'running' },
      });
      expect(await failure(() => workspace.impact('prod', AMOUNT, { snapshot: givenUp }))).toMatchObject({
        code: 'SNAPSHOT_NOT_FOUND',
        details: { source: 'prod', snapshot: givenUp, status: 'failed' },
      });
    });

    it('reads only: a question leaves the database as it was', async () => {
      const { database, workspace } = await setUp();
      const rows = (): unknown =>
        inStore(database, (store) =>
          ['component', 'component_version', 'reference', 'snapshot_component', 'snapshot_issue'].map(
            (table) => store.get(`SELECT count(*) AS n FROM ${table}`)?.['n'],
          ),
        );
      const before = rows();
      await workspace.impact('fixture', 'CustomObject:Invoice__c');
      await failure(() => workspace.impact('fixture', 'Invoice__c.Nope__c'));
      expect(rows()).toEqual(before);
    });

    it('takes the key of a component as it is written in an answer', async () => {
      const { workspace } = await setUp();
      const byName = await workspace.impact('fixture', 'Invoice__c.Amount__c');
      for (const named of [
        AMOUNT,
        'CustomField:Invoice__c.Amount__c',
        buildKey({ type: 'customfield', fullName: 'INVOICE__C.AMOUNT__C' }),
      ]) {
        expect(timeless(await workspace.impact('fixture', named))).toEqual(timeless(byName));
      }
    });
  },
);

describe('a question about a field of the contact named as an account shows it', () => {
  it('finds the field of the contact, for impact and access alike (decision record 0218)', async () => {
    const root = temp.next();
    const project = join(root, 'billing', 'force-app', 'main', 'default');
    mkdirSync(join(project, 'objects', 'Contact', 'fields'), { recursive: true });
    mkdirSync(join(project, 'classes'), { recursive: true });
    const xml = (type: string, body: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;
    writeFileSync(
      join(project, 'objects', 'Contact', 'fields', 'Glow__c.field-meta.xml'),
      xml('CustomField', '    <fullName>Glow__c</fullName>\n    <label>Glow</label>\n    <type>Text</type>\n'),
    );
    writeFileSync(
      join(project, 'classes', 'Glower.cls'),
      'public class Glower {\n    public static Object read(Account a) { return a.Glow__pc; }\n}\n',
    );
    writeFileSync(
      join(project, 'classes', 'Glower.cls-meta.xml'),
      xml('ApexClass', '    <apiVersion>62.0</apiVersion>\n    <status>Active</status>\n'),
    );
    writeFileSync(
      join(root, 'billing', 'sfdx-project.json'),
      '{"packageDirectories":[{"path":"force-app","default":true}],"sourceApiVersion":"62.0"}\n',
    );
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.billing]\nkind = "git"\nrepo = "billing"\n',
    );
    const workspace = await openWorkspace({ root, env: {} });
    await workspace.snapshot('billing');
    const glow = buildKey({ type: 'CustomField', fullName: 'Contact.Glow__c' });
    const asked = await workspace.impact('billing', 'Contact.Glow__c');
    expect(asked.component.key).toBe(glow);
    expect(asked.results.map((result) => result.key)).toContain('ApexClass:glower#method:read(account)');
    for (const named of ['Account.Glow__pc', 'CustomField:PersonAccount.GLOW__PC']) {
      expect(timeless(await workspace.impact('billing', named))).toEqual(timeless(asked));
      expect((await workspace.access('billing', named)).component.key).toBe(glow);
    }
  }, 60_000);
});

/** NPSP, a public codebase of `fixtures/corpora.toml`, where `pnpm run corpora:fetch` downloaded it. */
const NPSP = join(import.meta.dirname, '../../../.corpora/npsp');

describe('an impact question about a repository of a package project', () => {
  it.skipIf(!existsSync(NPSP))(
    'takes the components of NPSP for its own, also those named after a component of another package',
    async () => {
      const root = temp.next();
      cpSync(join(NPSP, 'force-app'), join(root, 'npsp', 'force-app'), { recursive: true });
      cpSync(join(NPSP, 'sfdx-project.json'), join(root, 'npsp', 'sfdx-project.json'));
      writeFileSync(join(root, 'orglens.toml'), 'schema_version = 1\n[sources.npsp]\nkind = "git"\nrepo = "npsp"\n');
      const workspace = await openWorkspace({ root, env: {} });
      const report = await workspace.snapshot('npsp');
      expect(report.types.filter((type) => type.packaged > 0)).toEqual([]);
      // NPSP holds the tab of an object of another package of the same family, and reads its fields.
      expect(report.types.find((type) => type.type === 'CustomTab')?.listed).toBeGreaterThan(0);
      const answer = await workspace.impact('npsp', 'Contact.npo02__TotalOppAmount__c', { packages: false });
      expect(answer.results).not.toEqual([]);
      expect(answer.packagesLeftOut).toBe(0);
      expect([answer.component, ...answer.results].filter((one) => one.package !== null)).toEqual([]);
    },
    120_000,
  );
});

describe('a question about a repository whose files the Salesforce library reads as a type no key can hold', () => {
  it('finds a component by its name alone, as before', async () => {
    // Since version 13.15.0 the Salesforce library reads a file below `enrichments/aiGeneratedDescriptions` of an
    // object as a component of the type `CustomObject.PilotAIGeneratedDescriptionEnrichment`, which no key can hold.
    const root = temp.next();
    const objects = join(root, 'billing', 'force-app', 'main', 'default', 'objects', 'Invoice__c');
    mkdirSync(join(objects, 'fields'), { recursive: true });
    mkdirSync(join(objects, 'enrichments', 'aiGeneratedDescriptions'), { recursive: true });
    const xml = (type: string, body: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;
    writeFileSync(
      join(objects, 'Invoice__c.object-meta.xml'),
      xml('CustomObject', '    <label>Invoice</label>\n    <pluralLabel>Invoices</pluralLabel>\n'),
    );
    writeFileSync(
      join(objects, 'fields', 'Amount__c.field-meta.xml'),
      xml('CustomField', '    <fullName>Amount__c</fullName>\n    <label>Amount</label>\n    <type>Number</type>\n'),
    );
    writeFileSync(
      join(objects, 'enrichments', 'aiGeneratedDescriptions', 'Invoice__c.aigenerateddescription'),
      'An invoice.\n',
    );
    writeFileSync(
      join(root, 'billing', 'sfdx-project.json'),
      '{"packageDirectories":[{"path":"force-app","default":true}],"sourceApiVersion":"62.0"}\n',
    );
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.billing]\nkind = "git"\nrepo = "billing"\n',
    );
    const workspace = await openWorkspace({ root, env: {} });
    const report = await workspace.snapshot('billing');
    expect(report.types.map((type) => type.type)).toContain('CustomObject.PilotAIGeneratedDescriptionEnrichment');
    const answer = await workspace.impact('billing', 'Invoice__c.Amount__c');
    expect(answer.component.key).toBe(buildKey({ type: 'CustomField', fullName: 'Invoice__c.Amount__c' }));
    expect((await workspace.impact('billing', 'Invoice__c')).component.key).toBe(
      buildKey({ type: 'CustomObject', fullName: 'Invoice__c' }),
    );
    // `orglens access` finds what it is asked about the same way.
    expect((await workspace.access('billing', 'Invoice__c.Amount__c')).component.key).toBe(answer.component.key);
  }, 60_000);
});
