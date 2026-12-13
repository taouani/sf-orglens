/**
 * A step of the live-org workflow: takes the model of the standard objects and fields of Salesforce from a scratch org
 * of its own (decision record 0186).
 *
 * It creates the scratch org from the Dev Hub with the definition of this repository,
 * `fixtures/standard-model/scratch-def.json`: the edition Enterprise with five features that orgs of clients often have
 * turned on (the answer of the maintainer to Q9 of the plan of the gate). It asks the org for the list of its objects
 * and for the description of each one whose name holds no `__`, with the code of the engine and the same two requests a
 * snapshot sends (`listObjects` and `describeObjects` of `sources/describe.ts`, decision records 0085 and 0168), and
 * deletes the org, also after a failure, as `scratch-org.ts` says. Nothing is deployed but the settings of the
 * definition, which the Salesforce library deploys while it creates the org, and no record of an object is read. Then
 * it hands the model (`standard-model.ts`) to the first process of the step, which checks its form and
 * writes it to the file the step is given (`own-output.ts`). The workflow keeps that file as an artifact for 7 days.
 *
 * What is printed: the edition and the features of the definition, which are words of this repository, how the
 * creation of the org went, how many objects the org lists, how many of them the model leaves out, how many were
 * described, how many fields and child relationships the model holds and leaves out, and for each feature whether the
 * sign of it that `FEATURE_SIGNS` names is in the model. Of any other name of the org only how many there are. The
 * first process adds the size of the file and its SHA-256.
 *
 * The step fails when the definition cannot be read, when the scratch org is not created, when the org gives no list,
 * when an object of the list is not described for another reason than that the org does not know it, when the model
 * lacks an object every org has (`EVERY_ORG`), when the delete of the org fails, and when the model does not have its
 * form. The model is handed over only where nothing failed. A Dev Hub that holds no active scratch org of the user any
 * more, so that nothing was left to delete, is no failure. An object the org lists and does not know, and a feature
 * whose sign the model lacks, are warnings.
 *
 *   node --no-warnings packages/engine/test/live/describe-standard.ts <file>
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeObjects, listObjects, type DescribeLimits } from '../../src/sources/describe.ts';
import type { OrgSession } from '../../src/sources/org.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { isObject, onScratchOrg, plural, until, type Json, type ScratchOrgOptions } from './scratch-org.ts';
import { modelProblems, modelText, standardModel, standardObjects, type StandardModel } from './standard-model.ts';

/** The folder of the repository. */
const ROOT = join(import.meta.dirname, '../../../..');
/** The definition of the scratch org, as this repository holds it. */
export const DEFINITION_FILE = 'fixtures/standard-model/scratch-def.json';

/**
 * For each feature of the definition, what the model holds where the org has the feature: an object, or a field of
 * an object. Each is a name of Salesforce, written here. Whether a fresh org without the feature lacks it is
 * `[unverified]`: the first run shows whether each is in the model.
 */
export const FEATURE_SIGNS: Readonly<Record<string, { readonly object: string; readonly field?: string }>> = {
  Communities: { object: 'Network' },
  ContactsToMultipleAccounts: { object: 'AccountContactRelation' },
  MultiCurrency: { object: 'Account', field: 'CurrencyIsoCode' },
  PersonAccounts: { object: 'Account', field: 'IsPersonAccount' },
  StateAndCountryPicklist: { object: 'Account', field: 'BillingCountryCode' },
};

/** After how many descriptions the step says how far it came. */
const PROGRESS_EVERY = 250;
/** Objects every org has. A model without one of them is not taken. */
export const EVERY_ORG: readonly string[] = ['Account', 'Contact', 'User'];
/**
 * How long the list and the descriptions are waited for, so that the org is deleted before the workflow stops the step:
 * the step has 60 minutes, of which the creation takes 20 at most.
 */
const DESCRIBE_MS = 30 * 60_000;

/** The definition, with its edition and its features. */
export interface StandardDefinition {
  readonly definition: Json;
  readonly edition: string;
  readonly features: readonly string[];
}

/** Reads the definition of the scratch org. Throws where it holds no edition or its features are no list of names. */
export function standardDefinition(text: string): StandardDefinition {
  const definition: unknown = JSON.parse(text);
  if (!isObject(definition)) throw new Error('The definition holds no object.');
  const { edition, features } = definition;
  if (typeof edition !== 'string' || edition === '') throw new Error('The definition names no edition.');
  if (!Array.isArray(features) || !features.every((one): one is string => typeof one === 'string')) {
    throw new Error('The features of the definition are no list of names.');
  }
  return { definition, edition, features };
}

/** Whether the model holds the sign of each feature, in one line. */
export function featureLine(log: PublicLog, model: StandardModel): { line: string; missing: number } {
  const objects = new Map(model.objects.map((object) => [object.name, object]));
  let missing = 0;
  const said = model.features.map((feature) => {
    const plainName = feature.split(':')[0] ?? '';
    const name = log.name(plainName) ?? '(a feature that is not shown)';
    const sign = FEATURE_SIGNS[plainName];
    if (sign === undefined) return `${name}: no sign known`;
    const object = objects.get(sign.object);
    const found =
      object !== undefined && (sign.field === undefined || object.fields.some((field) => field.name === sign.field));
    if (!found) missing += 1;
    return `${name}: ${sign.field === undefined ? sign.object : `${sign.object}.${sign.field}`} ${found ? 'found' : 'not found'}`;
  });
  return {
    line: `The sign of each feature in the model: ${said.length === 0 ? 'no feature' : said.join(', ')}.`,
    missing,
  };
}

/** The number of the run of the workflow, from the variable GitHub Actions sets, or `null`. */
const runNumber = (env: Readonly<Record<string, string | undefined>>): number | null => {
  const value = env['GITHUB_RUN_NUMBER'];
  return value !== undefined && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
};

/**
 * Asks the scratch org for the list of its objects and the description of each standard one, and makes the model of
 * them. `undefined` where the list or a description failed, which the log says.
 */
async function takeModel(
  log: PublicLog,
  scratch: OrgSession,
  standard: StandardDefinition,
  after: () => string,
  options: { readonly limits?: Partial<DescribeLimits> | undefined; readonly run?: number | null | undefined },
): Promise<StandardModel | undefined> {
  const list = await listObjects(scratch, { limits: options.limits });
  if (list.state !== 'whole') {
    log.fail([
      `The scratch org gave no list of its objects: ${log.code(list.code) ?? 'a failure whose code is not shown'}, after ${plural(list.requests, 'request', 'requests')}.`,
    ]);
    return undefined;
  }
  const asked = standardObjects(list.objects);
  log.say(
    `${after()}: the scratch org lists ${plural(list.objects.length, 'object', 'objects')}, of which ${String(asked.length)} hold no "__" in their names and are described.`,
  );
  const reading = await describeObjects(scratch, asked, {
    limits: options.limits,
    onProgress: (done, total) => {
      if (done % PROGRESS_EVERY === 0 && done < total)
        log.say(`${after()}: ${String(done)} of ${String(total)} described.`);
    },
  });
  log.say(
    `${after()}: ${plural(reading.descriptions.length, 'object is', 'objects are')} described, in ${plural(reading.requests, 'request', 'requests')}. ` +
      `The org does not know ${String(reading.unknown.length)}, and gave no description of ${String(reading.failed.length)} for another reason.`,
  );
  if (reading.failed.length > 0) {
    log.fail([
      `The scratch org did not describe every object it lists: ${log.code(reading.code) ?? 'a failure whose code is not shown'}. No model is handed over.`,
    ]);
    return undefined;
  }
  if (reading.unknown.length > 0) {
    log.say(
      `::warning::The scratch org lists ${plural(reading.unknown.length, 'object', 'objects')} it says it does not know. The model does not hold them.`,
    );
  }
  const made = standardModel({
    apiVersion: scratch.apiVersion,
    edition: standard.edition,
    features: standard.features,
    run: options.run !== undefined ? options.run : runNumber(process.env),
    descriptions: reading.descriptions,
  });
  const fields = made.model.objects.reduce((sum, object) => sum + object.fields.length, 0);
  const children = made.model.objects.reduce((sum, object) => sum + object.childRelationships.length, 0);
  log.say(
    `The model holds ${plural(made.model.objects.length, 'object', 'objects')}, ${plural(fields, 'field', 'fields')} and ` +
      `${plural(children, 'child relationship', 'child relationships')}, at API version ${log.version(made.model.apiVersion) ?? 'unknown'}. ` +
      `It leaves out ${String(made.left.fields)} fields and ` +
      `${String(made.left.childRelationships)} child relationships whose names hold "__".`,
  );
  const lacking = EVERY_ORG.filter((name) => !made.model.objects.some((object) => object.name === name));
  if (lacking.length > 0) {
    log.fail([`The model lacks objects every org has: ${lacking.join(', ')}. No model is handed over.`]);
    return undefined;
  }
  const signs = featureLine(log, made.model);
  log.say(signs.line);
  if (signs.missing > 0) {
    log.say(
      `::warning::The model lacks the sign of ${plural(signs.missing, 'feature', 'features')}. The scratch org may not have turned ${signs.missing === 1 ? 'it' : 'them'} on.`,
    );
  }
  return made.model;
}

/**
 * Creates the scratch org, describes its objects, deletes it, and hands over the model where nothing failed. `hand`
 * takes the text of the model; the step names the file it is written to.
 */
export async function describeStandard(
  log: PublicLog,
  hand: (text: string) => Promise<void>,
  options: ScratchOrgOptions & {
    /** The text of the definition. Default: the file of this repository. */
    definition?: string;
    /** Limits of the requests of the list and of the descriptions, for a test. */
    limits?: Partial<DescribeLimits>;
    /** The number of the run the model names. Default: the one GitHub Actions sets, or `null`. */
    run?: number | null;
    /** How long the list and the descriptions are waited for. Default: 30 minutes. */
    describeMs?: number;
  } = {},
): Promise<void> {
  let standard: StandardDefinition;
  try {
    standard = standardDefinition(options.definition ?? readFileSync(join(ROOT, DEFINITION_FILE), 'utf8'));
  } catch {
    log.fail([`The definition ${DEFINITION_FILE} could not be read. Nothing was sent.`]);
    return;
  }
  const shownFeatures = standard.features.map((feature) => log.name(feature.split(':')[0]) ?? '(not shown)');
  log.say(
    `The definition ${DEFINITION_FILE} asks for the edition ${log.name(standard.edition) ?? '(not shown)'} and ` +
      `${plural(standard.features.length, 'feature', 'features')}${shownFeatures.length === 0 ? '' : `: ${shownFeatures.join(', ')}`}.`,
  );

  let model: StandardModel | undefined;
  await onScratchOrg(
    log,
    'The standard objects were not described',
    standard.definition,
    null,
    options,
    async ({ scratch, after, abandon }) => {
      const describeMs = options.describeMs ?? DESCRIBE_MS;
      let listening = true;
      const taking = takeModel(
        until(log, () => listening),
        scratch,
        standard,
        after,
        options,
      );
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<'late'>((resolve) => {
        timer = setTimeout(() => {
          resolve('late');
        }, describeMs);
      });
      try {
        const taken = await Promise.race([taking, late]);
        if (taken === 'late') {
          // The reading goes on until the org is deleted, says nothing more, and is waited for a little after that.
          listening = false;
          abandon(taking.catch(() => undefined));
          log.fail([
            `The list and the descriptions of the scratch org did not end within ${String(Math.round(describeMs / 60_000))} minutes. They were not waited for, so that the org is deleted before the step is stopped.`,
          ]);
        } else {
          model = taken;
        }
      } finally {
        clearTimeout(timer);
      }
    },
  );
  if (model === undefined || log.failed) return;
  const text = modelText(model);
  if (!log.clean(text)) {
    log.fail(['The model holds a word of the settings of a login. It is not handed over.']);
    return;
  }
  const problems = modelProblems(text);
  if (problems.length > 0) {
    log.fail(['The model does not have the form it must have. It is not handed over.', ...problems.slice(0, 20)]);
    return;
  }
  await hand(text);
  log.say('The model is handed over.');
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  const [path] = given;
  if (given.length !== 1 || path === undefined || path === '') {
    await asStep(import.meta.filename, (log) => {
      log.fail(['The tool takes the file the model is written to. Nothing was sent.']);
      return Promise.resolve();
    });
  } else {
    await asStep(import.meta.filename, (log, hand) => describeStandard(log, hand), { path, problems: modelProblems });
  }
}
