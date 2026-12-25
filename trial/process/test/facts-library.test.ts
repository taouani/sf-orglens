/**
 * The readers held against the types of the Metadata API, as the Salesforce library declares them: every element of
 * them is read, left aside on purpose, or counted. A file with every element there is stands for all of them.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shippedStandardModel } from '../../../packages/engine/src/api/standard-model.ts';
import { buildKey } from '../../../packages/engine/src/core/keys.ts';
import { readXml, type XmlDocument } from '../../../packages/engine/src/extraction/xml.ts';
import { elementsOf, entryType } from '../../../packages/engine/test/helpers/library-types.ts';
import { readApproval } from '../src/facts/approvals.ts';
import { criterion, flowTest } from '../src/facts/conditions.ts';
import { LEFT_ASIDE, readFlowFile, RESOURCES_READ, STEPS_READ } from '../src/facts/flow-file.ts';
import { STANDARD_VALUE_SETS } from '../src/facts/objects.ts';
import { Part } from '../src/facts/part.ts';
import { literal } from '../src/facts/values.ts';
import { readAction, readRule } from '../src/facts/workflows.ts';
import { SENDS } from '../src/finder/acts.ts';
import { SHOWS_ONLY } from '../src/finder/describe.ts';
import type { StoredComponent } from '../src/snapshot.ts';
import { xml, type Made } from './made.ts';

const library = createRequire(import.meta.url).resolve('@salesforce/source-deploy-retrieve', {
  paths: [join(import.meta.dirname, '../../../packages/engine')],
});
const declared = readFileSync(
  createRequire(library).resolve('@salesforce/types/metadata').replace(/\.js$/, '.d.ts'),
  'utf8',
);
/** The type of every value in a flow. */
const VALUE = 'FlowElementReferenceOrValue';
/** The texts a type of the library allows. */
function allowed(type: string): string[] {
  const [, texts = ''] = new RegExp(`^export type ${type} =([^;{]*);`, 'm').exec(declared) ?? [];
  return [...texts.matchAll(/'([^']*)'/g)].map(([, text = '']) => text);
}

/**
 * An element of a type with everything the library says it can hold, but for elements of its own type. A value is a text,
 * since a file gives it in one form at a time.
 */
function everything(type: string, name: string, within: readonly string[] = []): Made {
  if (type === 'boolean') return true;
  if (type === 'number') return 1;
  if (type === VALUE) return { stringValue: 'Any' };
  const texts = allowed(type);
  if (texts[0] !== undefined) return texts[0];
  const held = elementsOf(type);
  if (held.length === 0) return `Any_${name}`;
  return Object.fromEntries(
    held.flatMap((one): [string, Made][] =>
      [...within, type].includes(entryType(one.type))
        ? []
        : [[one.name, everything(entryType(one.type), one.name, [...within, type])]],
    ),
  );
}

const documentOf = (text: string): XmlDocument => {
  const { document, issue } = readXml(new TextEncoder().encode(text));
  if (document === null) throw new Error(issue.message);
  return document;
};
const whole = (type: string, more: Record<string, Made> = {}): XmlDocument =>
  documentOf(xml(type, { ...(everything(type, type) as Record<string, Made>), ...more }));
const each = (names: readonly { readonly what: string }[]): string[] =>
  [...new Set(names.map(({ what }) => what))].sort();

const component = (type: string, name: string): StoredComponent => ({
  key: buildKey({ type, fullName: name }),
  parent: null,
  name,
  path: 'made.xml',
  attrs: {},
});

describe('a flow with every element of the library', () => {
  const flow = readFlowFile(whole('Flow'), buildKey({ type: 'Flow', fullName: 'Made' }), 'Made');

  it('has every element read, left aside or counted', () => {
    expect(each(flow.notRead)).toMatchInlineSnapshot(`
      [
        "Flow.collectionFilterCriteria",
        "Flow.dataLookups",
        "Flow.dynamicChoiceSets.collectionReference",
        "Flow.dynamicChoiceSets.filters",
        "Flow.dynamicChoiceSets.limit",
        "Flow.dynamicChoiceSets.object",
        "Flow.dynamicChoiceSets.outputAssignments",
        "Flow.dynamicChoiceSets.picklistField",
        "Flow.dynamicChoiceSets.sortField",
        "Flow.exitRules",
        "Flow.experiments",
        "Flow.stages",
        "Flow.start.activation",
        "Flow.start.activationDef",
        "Flow.start.activationTemplate",
        "Flow.start.capabilityTypes",
        "Flow.start.conditionLogic",
        "Flow.start.conditions",
        "Flow.start.contactPointDedupeWindowDays",
        "Flow.start.dataGraph",
        "Flow.start.dataTypeMappings",
        "Flow.start.entryType",
        "Flow.start.eventName",
        "Flow.start.eventType",
        "Flow.start.fanOutAction",
        "Flow.start.form",
        "Flow.start.individualObjectRelatedField",
        "Flow.start.inputs",
        "Flow.start.isAsync",
        "Flow.start.isContactPointDedupeEnabled",
        "Flow.start.listAction",
        "Flow.start.objectContainer",
        "Flow.start.platformDataType",
        "Flow.start.prioritizedContactPointsList",
        "Flow.start.publishSegment",
        "Flow.start.reentryMode",
        "Flow.start.relatedRecordObject",
        "Flow.start.relatedRecordPrimaryField",
        "Flow.start.relatedRecordReferenceField",
        "Flow.start.segment",
        "Flow.start.sendMsgToOneContactPtPerIndv",
        "Flow.start.triggeringDataGraph",
        "Flow.start.triggeringDataModelObjectPath",
        "Flow.start.triggers",
        "Flow.start.versionString",
        "Flow.steps",
        "Flow.transforms",
        "apexPluginCalls.inputParameters",
        "collectionProcessors.conditionLogic",
        "collectionProcessors.conditions",
        "collectionProcessors.formula",
        "collectionProcessors.limit",
        "collectionProcessors.mapItems",
        "collectionProcessors.outputSObjectType",
        "collectionProcessors.sortOptions",
        "decisions.attributes",
        "decisions.rules.attributes",
        "decisions.rules.conditions.aggregationField",
        "decisions.rules.conditions.aggregationOperator",
        "decisions.rules.conditions.conditionLogic",
        "decisions.rules.conditions.conditionType",
        "orchestratedStages.exitActionInputParameters",
        "orchestratedStages.exitActionName",
        "orchestratedStages.exitActionOutputParameters",
        "orchestratedStages.exitActionType",
        "orchestratedStages.exitConditionLogic",
        "orchestratedStages.exitConditions",
        "orchestratedStages.stageSteps.autoApprovalActionInputParameters",
        "orchestratedStages.stageSteps.autoApprovalActionName",
        "orchestratedStages.stageSteps.autoApprovalActionOutputParameters",
        "orchestratedStages.stageSteps.autoApprovalActionType",
        "orchestratedStages.stageSteps.entryActionInputParameters",
        "orchestratedStages.stageSteps.entryActionName",
        "orchestratedStages.stageSteps.entryActionOutputParameters",
        "orchestratedStages.stageSteps.entryActionType",
        "orchestratedStages.stageSteps.entryConditions.aggregationField",
        "orchestratedStages.stageSteps.entryConditions.aggregationOperator",
        "orchestratedStages.stageSteps.entryConditions.conditionLogic",
        "orchestratedStages.stageSteps.entryConditions.conditionType",
        "orchestratedStages.stageSteps.exitActionInputParameters",
        "orchestratedStages.stageSteps.exitActionName",
        "orchestratedStages.stageSteps.exitActionOutputParameters",
        "orchestratedStages.stageSteps.exitActionType",
        "orchestratedStages.stageSteps.exitConditionLogic",
        "orchestratedStages.stageSteps.exitConditions",
        "orchestratedStages.stageSteps.outputConfigParams",
        "orchestratedStages.stageSteps.outputParameters",
        "orchestratedStages.stageSteps.requiresMultiMemberApproval",
        "orchestratedStages.stageSteps.shouldLock",
        "orchestratedStages.stageSteps.stepSubtype:SortCollectionProcessor",
        "recordCreates.operationMultMatchingRecords",
        "recordCreates.operationOneMatchingRecord",
        "recordCreates.operationZeroMatchingRecords",
        "recordCreates.upsertExternalIdField",
        "recordCreates.upsertStandardIdField",
        "recordLookups.limit",
        "recordLookups.relatedRecords",
        "screens.actions",
        "screens.fields.attributes",
        "screens.fields.validationRule",
        "screens.fields.visibilityRule",
        "screens.rules",
        "screens.triggers",
        "waits.waitEvents.automationEventName",
        "waits.waitEvents.automationEventType",
        "waits.waitEvents.conditions.aggregationField",
        "waits.waitEvents.conditions.aggregationOperator",
        "waits.waitEvents.conditions.conditionLogic",
        "waits.waitEvents.conditions.conditionType",
        "waits.waitEvents.filterLogic",
        "waits.waitEvents.filters",
        "waits.waitEvents.interactionType",
        "waits.waitEvents.object",
        "waits.waitEvents.recordTriggerType",
      ]
    `);
  });

  it('leaves nothing aside that the library does not know', () => {
    for (const [type, names] of Object.entries(LEFT_ASIDE)) {
      const known = elementsOf(type).map(({ name }) => name);
      expect(
        names.filter((name) => !known.includes(name)),
        type,
      ).toEqual([]);
    }
    // Whatever is put aside goes through the table: only `leave` puts anything aside.
    const source = readFileSync(join(import.meta.dirname, '../src/facts/flow-file.ts'), 'utf8');
    expect(source.match(/\baside\(/g)).toHaveLength(1);
  });

  it('counts what a choice set reads, and which rows of a list a step keeps', () => {
    const counted = (one: Record<string, Made>): string[] =>
      each(readFlowFile(documentOf(xml('Flow', one)), buildKey({ type: 'Flow', fullName: 'Made' }), 'Made').notRead);
    const choices = { name: 'Made', dataType: 'String', displayField: 'Name', object: 'Waiver__c' };
    const filters = { field: 'Name', operator: 'EqualTo', value: { stringValue: 'Any' } };
    expect(counted({ dynamicChoiceSets: choices })).toEqual(['Flow.dynamicChoiceSets.object']);
    expect(
      counted({ dynamicChoiceSets: { ...choices, filterLogic: 'and', filters, limit: 1, sortField: 'Name' } }),
    ).toEqual(['filters', 'limit', 'object', 'sortField'].map((name) => `Flow.dynamicChoiceSets.${name}`));
    const sorted = { name: 'Made', collectionReference: 'rows', limit: 1, sortOptions: { sortOrder: 'Asc' } };
    expect(counted({ collectionProcessors: sorted })).toEqual([
      'collectionProcessors.limit',
      'collectionProcessors.sortOptions',
    ]);
    const stage = (more: Record<string, Made>): string[] =>
      counted({ orchestratedStages: { name: 'Made', stageSteps: { name: 'Any', shouldLock: false, ...more } } });
    expect(stage({ stepSubtype: 'InteractiveStep' })).toEqual([]);
    expect(stage({ stepSubtype: 'ApprovalStep', shouldLock: true })).toEqual([
      'orchestratedStages.stageSteps.shouldLock',
      'orchestratedStages.stageSteps.stepSubtype:ApprovalStep',
    ]);
  });

  it('has a reader for each kind of element and resource, or counts the kind as a whole', () => {
    const parts = elementsOf('Flow').filter(({ type }) => type.startsWith('Flow') && type.endsWith('[]'));
    const others = parts.map(({ name }) => name).filter((name) => !STEPS_READ.has(name) && !RESOURCES_READ.has(name));
    expect(others).toMatchInlineSnapshot(`
      [
        "collectionFilterCriteria",
        "customProperties",
        "dataLookups",
        "environments",
        "exitRules",
        "experiments",
        "processMetadataValues",
        "stages",
        "steps",
        "transforms",
      ]
    `);
    const known = parts.map(({ name }) => name);
    expect([...STEPS_READ, ...RESOURCES_READ].filter((name) => !known.includes(name))).toEqual([]);
  });
});

it('has each form of a value in a flow read or counted', () => {
  const forms = elementsOf(VALUE).map(({ name }) => name);
  const read = forms.filter((form) => {
    const document = documentOf(xml('Flow', { constants: { name: 'Made', value: { [form]: 'Any' } } }));
    return readFlowFile(document, buildKey({ type: 'Flow', fullName: 'Made' }), 'Made').notRead.length === 0;
  });
  expect(read).toMatchInlineSnapshot(`
    [
      "booleanValue",
      "dateTimeValue",
      "dateValue",
      "elementReference",
      "formulaDataType",
      "formulaExpression",
      "numberValue",
      "sobjectValue",
      "stringValue",
      "timeValue",
    ]
  `);
});

describe('the texts that the library allows', () => {
  const [left, right] = [{ is: 'field', of: 'record', path: 'Name' } as const, literal('true')];

  it('has each operator of a flow read or counted', () => {
    const operators = [...new Set([...allowed('FlowComparisonOperator'), ...allowed('FlowRecordFilterOperator')])];
    expect(operators.length).toBeGreaterThan(40);
    expect(operators.filter((one) => flowTest(left, one, right, one) === null)).toMatchInlineSnapshot(`
      [
        "None",
        "In",
        "NotIn",
        "IsAnniversaryOfToday",
        "IsNotAnniversaryOfToday",
        "IsToday",
        "IsTomorrow",
        "IsYesterday",
        "IsThisMonth",
        "IsNextMonth",
        "IsLastMonth",
        "ThisYear",
        "NextYear",
        "LastYear",
        "IsOn",
        "IsBefore",
        "IsAfter",
        "GreaterThanLastNumberOfDays",
        "LastNumberOfDays",
        "NextNumberOfDays",
        "LastNumberOfMonths",
        "NextNumberOfMonths",
        "LastNumberOfYears",
      ]
    `);
  });

  it('has each operation of a criterion read or counted', () => {
    const operations = allowed('FilterOperation');
    expect(operations.length).toBeGreaterThan(10);
    expect(operations.filter((one) => criterion(left, one, 'Any', null) === null)).toEqual(['within']);
  });

  it('has each trigger of a flow read or counted', () => {
    const triggers = allowed('FlowTriggerType');
    expect(triggers.length).toBeGreaterThan(20);
    const counted = triggers.filter((triggerType) => {
      const document = documentOf(xml('Flow', { start: { triggerType } }));
      return readFlowFile(document, buildKey({ type: 'Flow', fullName: 'Made' }), 'Made').notRead.length > 0;
    });
    expect(triggers.filter((one) => !counted.includes(one))).toEqual([
      'None',
      'Scheduled',
      'RecordBeforeSave',
      'RecordBeforeDelete',
      'RecordAfterSave',
      'PlatformEvent',
    ]);
  });
});

describe('workflow rules and approval processes with every element of the library', () => {
  const left = (document: XmlDocument, read: (part: Part) => unknown): string[] => {
    const part = new Part(document, document.root);
    read(part);
    return each(part.rest());
  };

  it('has every element of a rule read', () => {
    const rule = component('WorkflowRule', 'Waiver__c.Made');
    expect(left(whole('WorkflowRule'), (part) => readRule(part, rule))).toEqual([]);
    // No type of action, and no moment, is one that the reader does not know.
    for (const triggerType of allowed('WorkflowTriggerTypes')) {
      const counted = left(whole('WorkflowRule', { triggerType }), (part) => readRule(part, rule));
      expect(counted).toEqual(
        triggerType === 'OnRecursiveUpdate' ? ['WorkflowRule.triggerType:OnRecursiveUpdate'] : [],
      );
    }
    for (const type of allowed('WorkflowActionType')) {
      const actions = { name: 'Made', type };
      expect(left(whole('WorkflowRule', { actions }), (part) => readRule(part, rule))).toEqual([]);
    }
  });

  it('has every element of a field update read, and its field looked up in the analysis', () => {
    const update = component('WorkflowFieldUpdate', 'Waiver__c.Made');
    for (const operation of allowed('FieldUpdateOperation')) {
      const document = whole('WorkflowFieldUpdate', { operation, formula: 'TEXT(Name)' });
      expect(left(document, (part) => readAction(part, update, []))).toEqual(['WorkflowFieldUpdate.field']);
    }
  });

  it('has every element of an approval process read', () => {
    const process = component('ApprovalProcess', 'Waiver__c.Made');
    expect(left(whole('ApprovalProcess'), (part) => readApproval(part, process))).toEqual([]);
  });
});

describe('the table of standard value sets', () => {
  it('names sets the library knows, and picklists', () => {
    const { fullnames } = createRequire(library)('./registry/stdValueSetRegistry.json') as { fullnames: string[] };
    expect(Object.keys(STANDARD_VALUE_SETS).filter((name) => !fullnames.includes(name))).toEqual([]);
    const types = new Map<string, string>(
      shippedStandardModel().objects.flatMap(({ name, fields }) =>
        fields.map((field) => [`${name}.${field.name}`, field.type] as const),
      ),
    );
    const fields = Object.values(STANDARD_VALUE_SETS).flat();
    // The org the model was taken from lacks some of the objects and fields.
    const known = fields.filter((name) => types.has(name));
    expect(known.length).toBeGreaterThan(30);
    expect(known.filter((name) => types.get(name) !== 'picklist')).toEqual([]);
  });
});

it('knows each action of a flow that tells somebody something, by the names of the library', () => {
  const actions = allowed('InvocableActionType');
  expect(actions.length).toBeGreaterThan(100);
  expect([...SENDS].filter((one) => !actions.includes(one))).toEqual([]);
  // What a name says is not enough to know. Each of these was looked at, and is not taken for a message.
  const like = /send|post|notif|mail|message|sms|survey/i;
  expect(actions.filter((one) => like.test(one) && !SENDS.has(one))).toMatchInlineSnapshot(`
    [
      "generateEmailSummaryPdf",
      "captureVoiceMessageAsyncAction",
      "postCallExperienceAction",
      "sendSalesCadenceEvent",
      "addMessageToQuipDocument",
      "exportSurveyResponses",
      "slackUpdateMessage",
      "slackPinMessage",
      "performSurveySentimentAnalysis",
      "industriesSendApexAsyncRequest",
      "cdpSendToActivation",
      "industriesSendExtAsyncRequest",
      "transformQueryForEmail",
      "b2cPostProcessPayment",
      "einsteinGenerateMessages",
      "draftOrReviseEmail",
      "getDraftOrReviseEmailPrompt",
      "draftServiceEmail",
      "postDraftInvoiceBatchRun",
      "postDraftInvoice",
      "voidPostedCreditMemo",
      "postDraftCreditMemo",
      "generateLoyaltyPromotionEmail",
      "saveCampaignFlowMessages",
      "getUsersFromEmailAddresses",
      "getAcctOpptyFromEmailAddr",
      "trgrOnSmsSubscription",
      "trgrOnEmailSubscription",
      "trgrOnEmailOpenEngagement",
      "trgrOnEmailLinkClickEngagement",
      "trgrOnMceEmailClickEngagement",
      "trgrOnEmailBounceEngagement",
      "trgrOnEmailResponseEngagement",
      "trgrOnSmsLinkClickEngagement",
      "trgrOnSmsDeliveryFailureEngagement",
      "trgrOnSmsResponseEngagement",
      "getContcLeadsFromEmailAddr",
      "getRelevantUsersByNameOrEmail",
      "trgrOnOtbdEngmtCntntSend",
      "getGrndDataServiceRepliesEmail",
      "postPlanExecutionActions",
      "sendToJourney",
      "sendDistMktgMessageEvent",
      "getRelatedEmails",
      "createSocialPost",
      "bulkEnqueuePostingsToGenLeads",
      "sendConversationFeedback",
      "cdpSubmitChatMessage",
      "cdpSubmitChatMessageDataQA",
      "postManagedContent",
      "getFollowupEmailContext",
      "manualEmailCadenceAction",
    ]
  `);
});

it('knows the parts of a screen that ask for nothing, by the names of the library', () => {
  const types = allowed('FlowScreenFieldType');
  expect(types.length).toBeGreaterThan(10);
  expect([...SHOWS_ONLY].filter((one) => !types.includes(one))).toEqual([]);
});
