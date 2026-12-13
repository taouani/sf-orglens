/*
 * Times the comparison of two synthetic orgs (pass mark 6 of the plan of Phase 4, decision record 0037).
 *
 *   node bench/compare.mjs [factor] [--runs n] [--targets] [--out file.json]
 *
 *   factor     the size of the orgs, as in bench/store.mjs: 1 is the org of Phase 0, 2 (the default) about 100,000
 *              components as an org lists them, the size of the targets of record 0037 (record 0146)
 *   --runs     how often each comparison is run, by the engine and as each command, and each impact question as
 *              each command, default 3
 *   --targets  also measures the other targets it can on the first org (work package 6 of the plan of the
 *              correctness gate): the impact question as a command, and the analysis of its files by the engine
 *   --out      also writes the measurements as JSON into this file
 *
 * The synthetic org of bench/generate.mjs holds no files. This script writes them: for each top-level component of
 * the org the files a repository in the source format holds of its type, as text a person would recognise, with every
 * field, method and element of the generator in them. It writes three snapshots into the database of a new workspace
 * of the built command line:
 *
 *   a        the first org
 *   b@2      the second org: the first, with 0.8 percent of the files changed in what they mean, one top-level
 *            component in a thousand removed, and as many added, so that about 1 percent of the files differ
 *   b@3      the second org, with every file of an object and of a field (`objects/`) holding the elements an org
 *            writes where a file gives nothing, which the table of defaults explains, as an org held against its
 *            repository does. The object of the custom metadata type gets none, and its field neither
 *
 * Each snapshot gets an analysis written as bench/store.mjs writes it: the components and references of the
 * generator, with the version of each component that a changed file holds changed. Both sides are analysed by the
 * version of the engine that compares them, so the comparison also holds what the analyses found, and each analysis
 * keeps the components its files resolve into, as an analysis of that version does (decision record 0151): the script
 * resolves them with the engine and measures that too.
 *
 * It measures, for `a` against `b@2` and against `b@3`: the time of `compareOf` of the engine on a database that was
 * just opened, in the process of this script, and the time and the most memory of `orglens compare` run as a command,
 * with `--json` and as text, with the start of Node.js and the printing. The first `compareOf` of the process also
 * loads the Salesforce library and finds the code of the engine not yet compiled by Node.js, and every one runs beside
 * the memory of the generator. `compareOf` runs from the source of the engine and the command from its build: the
 * script warns where a file of the source is newer than the build, which then measures other code.
 *
 * With --targets it also counts the components of the first org as an org lists them (a top-level component or a
 * field), and measures on it, after the comparisons: `orglens impact` as a command, with `--json` and as text, from
 * the field that most references of the generator point at and from an ordinary one, the one in the middle of the
 * fields that something refers to, by how many do, as bench/store.mjs chooses them; and then `orglens analyse`, which
 * analyses the files of the first org with the engine, in place of the analysis of the generator. The analysis comes
 * last, since it replaces what the impact questions read.
 *
 * It needs a build (pnpm run build) and no network. The workspace is in a temporary folder, which is removed at the
 * end, also when the script fails. A run that is interrupted leaves its folder, since a signal ends the process at
 * once (a handler of the signal would wait for work that is synchronous), and the next run removes such folders once
 * they are an hour old.
 */
import { spawnSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compareOf } from '../packages/engine/src/api/compare.ts';
import { buildKey } from '../packages/engine/src/core/keys.ts';
import { engineVersion } from '../packages/engine/src/core/version.ts';
import { resolveComponents } from '../packages/engine/src/sources/resolve.ts';
import { writeAnalysis } from '../packages/engine/src/store/analysis.ts';
import { nodeSqliteDriver } from '../packages/engine/src/store/node-sqlite.ts';
import { openStore } from '../packages/engine/src/store/open.ts';
import { addSnapshotFile, ensureSource, insertSnapshot, snapshotTree } from '../packages/engine/src/store/snapshots.ts';
import { buildUniverse, contentHash, initialState } from './generate.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'packages/cli/dist/bin.js');

// Some versions of pnpm pass the "--" of "pnpm run bench:compare -- 2" on to the script.
const args = process.argv.slice(2).filter((arg, index) => !(index === 0 && arg === '--'));
/** Takes an option with its value out of the arguments. */
function option(name, fallback) {
  const at = args.indexOf(name);
  if (at === -1) return fallback;
  const [, value] = args.splice(at, 2);
  if (value === undefined || value.startsWith('--')) usage();
  return value;
}
function usage() {
  console.error('usage: node bench/compare.mjs [factor] [--runs n] [--targets] [--out file.json]');
  process.exit(2);
}
const runs = Number(option('--runs', '3'));
const outFile = option('--out', undefined);
const targets = args.includes('--targets');
if (targets) args.splice(args.indexOf('--targets'), 1);
const [factorArg = '2'] = args;
const factor = Number(factorArg);
if (
  !(Number.isFinite(factor) && factor > 0 && factor <= 20) ||
  !(Number.isInteger(runs) && runs >= 1) ||
  args.length > 1 ||
  args.some((arg) => arg.startsWith('--'))
) {
  usage();
}
if (!fs.existsSync(bin)) {
  console.error('The command line is not built. Run "pnpm run build" first.');
  process.exit(1);
}
/** The time of the newest file below a folder, of the files whose name ends with one of the endings. */
function newest(folder, endings) {
  let latest = 0;
  for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && endings.some((ending) => entry.name.endsWith(ending))) {
      latest = Math.max(latest, fs.statSync(path.join(entry.parentPath, entry.name)).mtimeMs);
    }
  }
  return latest;
}
for (const name of ['engine', 'cli']) {
  if (
    newest(path.join(root, 'packages', name, 'src'), ['.ts']) >
    newest(path.join(root, 'packages', name, 'dist'), ['.js'])
  ) {
    console.error(
      `A file of packages/${name}/src is newer than its build: the command measures other code than the engine.` +
        ' Run "pnpm run build" first.',
    );
  }
}

const remove = (folder) => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
for (const name of fs.readdirSync(os.tmpdir())) {
  const leftover = path.join(os.tmpdir(), name);
  try {
    if (name.startsWith('orglens-compare-') && Date.now() - fs.statSync(leftover).mtimeMs > 3_600_000) remove(leftover);
  } catch {
    // Somebody else's folder, or one that is just being removed.
  }
}
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'orglens-compare-'));
process.on('exit', () => remove(temporary));

const now = () => Number(process.hrtime.bigint()) / 1e6;
const seconds = (milliseconds) => +(milliseconds / 1000).toFixed(2);
const megabytes = (bytes) => +(bytes / 1048576).toFixed(1);

/**
 * A module each command is started with: when the process ends, it writes the most memory the process held, in
 * kilobytes, to the file the variable names (as in bench/corpora.mjs).
 */
const peakModule = path.join(temporary, 'peak.mjs');
fs.writeFileSync(
  peakModule,
  "import fs from 'node:fs';\n" +
    "process.on('exit', () => fs.writeFileSync(process.env.ORGLENS_BENCH_PEAK, String(process.resourceUsage().maxRSS)));\n",
);
const peakFile = path.join(temporary, 'peak.txt');

/** Runs one command in the workspace and gives its time, its most memory in MiB and what it printed. */
function orglens(workspace, command, allowed = [0]) {
  fs.rmSync(peakFile, { force: true });
  const start = now();
  const result = spawnSync(process.execPath, ['--import', pathToFileURL(peakModule).href, bin, ...command], {
    cwd: workspace,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    env: { ...process.env, ORGLENS_BENCH_PEAK: peakFile },
  });
  const milliseconds = now() - start;
  if (!allowed.includes(result.status)) {
    throw new Error(`orglens ${command.join(' ')} ended with ${String(result.status)}: ${result.stderr}`);
  }
  const mebibytes = +(Number(fs.readFileSync(peakFile, 'utf8')) / 1024).toFixed(0);
  return { milliseconds, mebibytes, stdout: result.stdout, status: result.status };
}

// The org. The generator names its components in its own way: each gets the type, the full name and the files it
// has in a repository.
const universe = buildUniverse(42, factor);
const { N, type, name, parent, top } = universe;
const ROOT = 'force-app/main/default';
const FOLDER = 'Bench';
const SETTING = 'Bench_Setting';
const fullName = new Array(N);
const keys = new Array(N);
/** The file each component is defined in, as the analysis names it. */
const definedIn = new Array(N);
for (let i = 0; i < N; i++) {
  const p = parent[i];
  const sub = (kind, subName) => buildKey({ type: type[p], fullName: fullName[p], subs: [{ kind, name: subName }] });
  switch (type[i]) {
    case 'CustomField':
      fullName[i] = `${fullName[p]}.${name[i]}`;
      keys[i] = buildKey({ type: 'CustomField', fullName: fullName[i] });
      definedIn[i] = `${ROOT}/objects/${fullName[p]}/fields/${name[i]}.field-meta.xml`;
      break;
    case 'ApexMethod':
      keys[i] = sub('method', `${name[i]}()`);
      break;
    case 'FlowElement':
      keys[i] = sub('element', name[i]);
      break;
    default:
      if (p >= 0) {
        keys[i] = sub('value', name[i]);
        break;
      }
      fullName[i] =
        type[i] === 'CustomMetadata'
          ? `${SETTING}.${name[i]}`
          : type[i] === 'EmailTemplate' || type[i] === 'Report'
            ? `${FOLDER}/${name[i]}`
            : name[i];
      keys[i] = buildKey({ type: type[i], fullName: fullName[i] });
  }
  if (definedIn[i] === undefined) definedIn[i] = p < 0 ? mainFile(i) : definedIn[top[i]];
}
if (new Set(keys).size !== keys.length) throw new Error('Two components of the synthetic org have one key.');

/** The file of a top-level component that the analysis names as where it is defined. */
function mainFile(i) {
  const n = name[i];
  switch (type[i]) {
    case 'CustomObject':
      return `${ROOT}/objects/${n}/${n}.object-meta.xml`;
    case 'ApexClass':
      return `${ROOT}/classes/${n}.cls`;
    case 'ApexTrigger':
      return `${ROOT}/triggers/${n}.trigger`;
    case 'Flow':
      return `${ROOT}/flows/${n}.flow-meta.xml`;
    case 'Layout':
      return `${ROOT}/layouts/${n}.layout-meta.xml`;
    case 'PermissionSet':
      return `${ROOT}/permissionsets/${n}.permissionset-meta.xml`;
    case 'Profile':
      return `${ROOT}/profiles/${n}.profile-meta.xml`;
    case 'LightningComponentBundle':
      return `${ROOT}/lwc/${n}/${n}.js`;
    case 'CustomMetadata':
      return `${ROOT}/customMetadata/${SETTING}.${n}.md-meta.xml`;
    case 'EmailTemplate':
      return `${ROOT}/email/${FOLDER}/${n}.email`;
    case 'Report':
      return `${ROOT}/reports/${FOLDER}/${n}.report-meta.xml`;
    case 'CustomLabel':
      return `${ROOT}/labels/CustomLabels.labels-meta.xml`;
    case 'StaticResource':
      return `${ROOT}/staticresources/${n}.resource-meta.xml`;
    case 'FlexiPage':
      return `${ROOT}/flexipages/${n}.flexipage-meta.xml`;
    case 'QuickAction':
      return `${ROOT}/quickActions/${n}.quickAction-meta.xml`;
    default:
      throw new Error(`The benchmark writes no file of the type ${type[i]}.`);
  }
}

/** A number from 0 to 999 for a text, the same in every run. */
const thousandth = (text) => createHash('sha256').update(text).digest().readUInt32BE(0) % 1000;

// The files. Each writer takes whether the file is changed, and changes what it means where it is.
const xml = (root, body, attributes = '') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://soap.sforce.com/2006/04/metadata"${attributes}>\n${body}</${root}>\n`;
const el = (element, text, depth = 1) => `${'    '.repeat(depth)}<${element}>${text}</${element}>\n`;
const block = (element, inner, depth = 1) =>
  `${'    '.repeat(depth)}<${element}>\n${inner}${'    '.repeat(depth)}</${element}>\n`;
const changedText = (text, changed) => (changed ? `${text} Changed in the second org.` : text);
const children = (i) => universe.childrenOf.get(i) ?? [];
const fieldNames = universe.fields.map((field) => fullName[field]);
/** Some fields of the org for the component `i`, the same in every run. */
const someFields = (i, count) =>
  Array.from({ length: count }, (_, at) => fieldNames[(i * 7919 + at * 104729) % fieldNames.length]);

/** What an org writes into the file of an object where the file gives nothing. */
const OBJECT_DEFAULTS = (() => {
  const overrides = [];
  for (const action of ['Accept', 'CancelEdit', 'Clone', 'Delete', 'Edit', 'List', 'New', 'SaveEdit', 'Tab', 'View']) {
    for (const form of [null, 'Large', 'Small']) {
      overrides.push(
        block(
          'actionOverrides',
          el('actionName', action, 2) + (form === null ? '' : el('formFactor', form, 2)) + el('type', 'Default', 2),
        ),
      );
    }
  }
  return [
    ...overrides,
    el('allowInChatterGroups', 'false'),
    el('compactLayoutAssignment', 'SYSTEM'),
    el('enableActivities', 'false'),
    el('enableBulkApi', 'true'),
    el('enableFeeds', 'false'),
    el('enableHistory', 'false'),
    el('enableLicensing', 'false'),
    el('enableReports', 'false'),
    el('enableSearch', 'false'),
    el('enableSharing', 'true'),
    el('enableStreamingApi', 'true'),
    el('externalSharingModel', 'Private'),
    `    <searchLayouts></searchLayouts>\n`,
    el('visibility', 'Public'),
  ].join('');
})();
const FIELD_DEFAULTS = ['externalId', 'trackFeedHistory', 'trackHistory', 'trackTrending', 'unique']
  .map((element) => el(element, 'false'))
  .join('');

function objectFile(i, changed, withDefaults) {
  const n = name[i];
  return xml(
    'CustomObject',
    el('deploymentStatus', 'Deployed') +
      el('description', changedText(`The object ${n} of the synthetic org.`, changed)) +
      el('label', n.replace(/__c$/, '').replace(/_/g, ' ')) +
      block('nameField', el('label', 'Name', 2) + el('type', 'Text', 2)) +
      el('pluralLabel', `${n.replace(/__c$/, '').replace(/_/g, ' ')} Records`) +
      el('sharingModel', 'ReadWrite') +
      (withDefaults ? OBJECT_DEFAULTS : ''),
  );
}

function fieldFile(i, changed, withDefaults) {
  const kinds = [
    el('length', '255') + el('type', 'Text'),
    el('precision', '18') + el('scale', '2') + el('type', 'Number'),
    el('defaultValue', 'false') + el('type', 'Checkbox'),
    el('type', 'Date'),
  ];
  return xml(
    'CustomField',
    el('fullName', name[i]) +
      el('description', changedText(`The field ${name[i]} of the synthetic org.`, changed)) +
      el('label', name[i].replace(/__c$/, '').replace(/_/g, ' ')) +
      kinds[i % kinds.length] +
      (withDefaults ? FIELD_DEFAULTS + el('required', 'false') : ''),
  );
}

function classFile(i, changed) {
  const methods = children(i).map((method, at) => {
    const last = changed && at === 0 ? 'return total + 1;' : 'return total;';
    return (
      `\n    public static Object ${name[method]}() {\n` +
      `        Integer total = 0;\n` +
      `        for (Integer i = 0; i < ${String(10 + (method % 90))}; i++) {\n` +
      `            total += i;\n` +
      `        }\n` +
      `        ${last}\n` +
      `    }\n`
    );
  });
  return `public with sharing class ${name[i]} {\n    // A class of the synthetic org.\n${methods.join('')}}\n`;
}

const apexMeta = (kind, changed) => xml(kind, el('apiVersion', changed ? '62.0' : '61.0') + el('status', 'Active'));

const triggerFile = (i, changed) =>
  `trigger ${name[i]} on Account (before insert, before update) {\n` +
  `    for (Account record : Trigger.new) {\n` +
  `        record.Description = '${changed ? 'Changed' : 'Synthetic'}';\n` +
  `    }\n}\n`;

const FLOW_TAGS = {
  ActionCall: 'actionCalls',
  Assignment: 'assignments',
  Decision: 'decisions',
  Loop: 'loops',
  RecordCreate: 'recordCreates',
  RecordLookup: 'recordLookups',
  RecordUpdate: 'recordUpdates',
  Screen: 'screens',
  Subflow: 'subflows',
};
function flowFile(i, changed) {
  const elements = children(i).map((element, at) => {
    const tag = FLOW_TAGS[name[element].split('_')[0]];
    return block(
      tag,
      el('name', name[element], 2) +
        el('description', `An element of the flow ${name[i]}.`, 2) +
        el('label', changedText(name[element].replace(/_/g, ' '), changed && at === 0), 2) +
        el('locationX', String(176 + (at % 3) * 264), 2) +
        el('locationY', String(134 + at * 120), 2),
    );
  });
  return xml(
    'Flow',
    el('apiVersion', '61.0') +
      elements.join('') +
      el('label', name[i].replace(/_/g, ' ')) +
      el('processType', 'AutoLaunchedFlow') +
      block('start', el('locationX', '50', 2) + el('locationY', '0', 2)) +
      el('status', 'Active'),
  );
}

function layoutFile(i, changed) {
  const items = someFields(i, 12)
    .map((field) => block('layoutItems', el('behavior', 'Edit', 4) + el('field', field.split('.')[1], 4), 3))
    .join('');
  return xml(
    'Layout',
    block(
      'layoutSections',
      el('customLabel', 'false', 2) +
        el('detailHeading', 'false', 2) +
        el('editHeading', 'true', 2) +
        el('label', changedText('Information', changed), 2) +
        block('layoutColumns', items, 2) +
        el('style', 'TwoColumnsTopToBottom', 2),
    ) +
      el('showEmailCheckbox', 'false') +
      el('showHighlightsPanel', 'false') +
      el('showInteractionLogPanel', 'false') +
      el('showRunAssignmentRulesCheckbox', 'false') +
      el('showSubmitAndAttachButton', 'false'),
  );
}

function permissionsFile(kind, i, changed) {
  const fields = someFields(i, 10)
    .sort()
    .map((field) =>
      block(
        'fieldPermissions',
        el('editable', String(i % 2 === 0), 2) + el('field', field, 2) + el('readable', 'true', 2),
      ),
    )
    .join('');
  const own =
    kind === 'Profile'
      ? el('custom', 'true') +
        fields +
        el('userLicense', 'Salesforce') +
        ['ApiEnabled', 'EditTask', 'RunReports', 'ViewSetup']
          .map((permission) => block('userPermissions', el('enabled', 'true', 2) + el('name', permission, 2)))
          .join('')
      : fields + el('hasActivationRequired', 'false') + el('label', name[i].replace(/_/g, ' '));
  return xml(kind, el('description', changedText(`The ${kind} ${name[i]}.`, changed)) + own);
}

const resourceBody = (i, changed) =>
  Array.from(
    { length: 60 },
    (_, line) => `Line ${String(line)} of the static resource ${name[i]}${changed && line === 0 ? ', changed' : ''}.`,
  ).join('\n') + '\n';

/**
 * The files of one top-level component, and the components whose version the change of a file changes: the component,
 * and the method or the element that holds the change.
 */
function filesOf(i, differs, objectsDiffer) {
  const n = name[i];
  const files = [];
  const changedParts = new Set();
  const add = (at, write) => {
    const changed = differs(at);
    files.push([at, write(changed)]);
    return changed;
  };
  const mark = (changed, ...components) => {
    if (changed) for (const component of components) changedParts.add(component);
  };
  switch (type[i]) {
    case 'CustomObject': {
      mark(add(definedIn[i], (changed) => objectFile(i, changed, objectsDiffer)) || objectsDiffer, i);
      for (const field of children(i)) {
        mark(add(definedIn[field], (changed) => fieldFile(field, changed, objectsDiffer)) || objectsDiffer, field);
      }
      break;
    }
    case 'ApexClass':
      mark(
        add(definedIn[i], (changed) => classFile(i, changed)),
        i,
        ...children(i).slice(0, 1),
      );
      mark(
        add(`${definedIn[i]}-meta.xml`, (changed) => apexMeta('ApexClass', changed)),
        i,
      );
      break;
    case 'ApexTrigger':
      mark(
        add(definedIn[i], (changed) => triggerFile(i, changed)),
        i,
      );
      mark(
        add(`${definedIn[i]}-meta.xml`, (changed) => apexMeta('ApexTrigger', changed)),
        i,
      );
      break;
    case 'Flow':
      mark(
        add(definedIn[i], (changed) => flowFile(i, changed)),
        i,
        ...children(i).slice(0, 1),
      );
      break;
    case 'Layout':
      mark(
        add(definedIn[i], (changed) => layoutFile(i, changed)),
        i,
      );
      break;
    case 'PermissionSet':
    case 'Profile':
      mark(
        add(definedIn[i], (changed) => permissionsFile(type[i], i, changed)),
        i,
      );
      break;
    case 'LightningComponentBundle': {
      const folder = `${ROOT}/lwc/${n}`;
      mark(
        add(
          `${folder}/${n}.js`,
          (changed) =>
            `import { LightningElement, api } from 'lwc';\n\nexport default class ${n.replace(/_/g, '')} extends LightningElement {\n` +
            `    @api recordId;\n    label = '${changed ? 'Changed' : 'Synthetic'}';\n}\n`,
        ),
        i,
      );
      mark(
        add(`${folder}/${n}.html`, (changed) => `<template>\n    <p>{label}${changed ? '!' : ''}</p>\n</template>\n`),
        i,
      );
      mark(
        add(`${folder}/${n}.js-meta.xml`, (changed) =>
          xml('LightningComponentBundle', el('apiVersion', '61.0') + el('isExposed', String(changed))),
        ),
        i,
      );
      break;
    }
    case 'CustomMetadata':
      mark(
        add(definedIn[i], (changed) =>
          xml(
            'CustomMetadata',
            el('label', n.replace(/_/g, ' ')) +
              el('protected', 'false') +
              block(
                'values',
                el('field', 'Value__c', 2) +
                  `        <value xsi:type="xsd:string">${changedText(`Setting ${n}.`, changed)}</value>\n`,
              ),
            ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"',
          ),
        ),
        i,
      );
      break;
    case 'EmailTemplate':
      mark(
        add(definedIn[i], (changed) =>
          [
            'Dear {!Contact.FirstName},',
            '',
            changedText(`This is the template ${n} of the synthetic org.`, changed),
            'Your account {!Account.Name} has news for you.',
            '',
            'Regards,',
            '{!User.Name}',
            '',
          ].join('\n'),
        ),
        i,
      );
      mark(
        add(`${definedIn[i]}-meta.xml`, (changed) =>
          xml(
            'EmailTemplate',
            el('available', 'true') +
              el('encodingKey', 'UTF-8') +
              el('name', n.replace(/_/g, ' ')) +
              el('style', 'none') +
              el('subject', changedText('News about your account', changed)) +
              el('type', 'text') +
              el('uiType', 'Aloha'),
          ),
        ),
        i,
      );
      break;
    case 'Report':
      mark(
        add(definedIn[i], (changed) =>
          xml(
            'Report',
            ['OPPORTUNITY_NAME', 'ACCOUNT_NAME', 'AMOUNT', 'CLOSE_DATE', changed ? 'STAGE_NAME' : 'OWNER_FULL_NAME']
              .map((column) => block('columns', el('field', column, 2)))
              .join('') +
              el('format', 'Tabular') +
              el('name', n.replace(/_/g, ' ')) +
              el('reportType', 'Opportunity') +
              el('scope', 'organization') +
              el('showDetails', 'true') +
              block('timeFrameFilter', el('dateColumn', 'CLOSE_DATE', 2) + el('interval', 'INTERVAL_CUSTOM', 2)),
          ),
        ),
        i,
      );
      break;
    case 'StaticResource':
      mark(
        add(definedIn[i], (changed) =>
          xml('StaticResource', el('cacheControl', changed ? 'Public' : 'Private') + el('contentType', 'text/plain')),
        ),
        i,
      );
      mark(
        add(`${ROOT}/staticresources/${n}.resource`, (changed) => resourceBody(i, changed)),
        i,
      );
      break;
    case 'FlexiPage':
      mark(
        add(definedIn[i], (changed) =>
          xml(
            'FlexiPage',
            block('flexiPageRegions', el('name', 'main', 2) + el('type', 'Region', 2)) +
              el('masterLabel', changedText(n.replace(/_/g, ' '), changed)) +
              block('template', el('name', 'flexipage:defaultAppHomeTemplate', 2)) +
              el('type', 'AppPage'),
          ),
        ),
        i,
      );
      break;
    case 'QuickAction':
      mark(
        add(definedIn[i], (changed) =>
          xml(
            'QuickAction',
            el('description', changedText(`The action ${n}.`, changed)) +
              el('label', n.replace(/_/g, ' ')) +
              el('optionsCreateFeedItem', 'true') +
              el('standardLabel', 'LogACall') +
              el('type', 'LogACall'),
          ),
        ),
        i,
      );
      break;
    case 'CustomLabel':
      // The labels are in one file, which `labelsFile` writes.
      break;
    default:
      throw new Error(`The benchmark writes no file of the type ${type[i]}.`);
  }
  return { files, changedParts };
}

const LABELS = `${ROOT}/labels/CustomLabels.labels-meta.xml`;
/** The file of the labels of the org, and the label that holds its change. */
function labelsFile(labels, changed) {
  return xml(
    'CustomLabels',
    labels
      .map((label, at) =>
        block(
          'labels',
          el('fullName', name[label], 2) +
            el('categories', 'Bench', 2) +
            el('language', 'en_US', 2) +
            el('protected', 'false', 2) +
            el('shortDescription', name[label].replace(/_/g, ' '), 2) +
            el('value', changedText(`The text of ${name[label]}.`, changed && at === 0), 2),
        ),
      )
      .join(''),
  );
}

/** Files that are no component of the generator: the folders and the type of the custom metadata. */
const FIXED = [
  [
    `${ROOT}/email/${FOLDER}.emailFolder-meta.xml`,
    xml('EmailFolder', el('accessType', 'Public') + el('name', FOLDER) + el('publicFolderAccess', 'ReadWrite')),
  ],
  [
    `${ROOT}/reports/${FOLDER}.reportFolder-meta.xml`,
    xml('ReportFolder', el('accessType', 'Public') + el('name', FOLDER) + el('publicFolderAccess', 'ReadWrite')),
  ],
  [
    `${ROOT}/objects/${SETTING}__mdt/${SETTING}__mdt.object-meta.xml`,
    xml(
      'CustomObject',
      el('label', 'Bench Setting') + el('pluralLabel', 'Bench Settings') + el('visibility', 'Public'),
    ),
  ],
  [
    `${ROOT}/objects/${SETTING}__mdt/fields/Value__c.field-meta.xml`,
    xml('CustomField', el('fullName', 'Value__c') + el('label', 'Value') + el('length', '255') + el('type', 'Text')),
  ],
];

// The two orgs: the first holds the top-level components the generator starts with. The second removes one in a
// thousand of them and adds as many of those the generator keeps in reserve.
const first = initialState(universe).alive;
const aliveTops = universe.tops.filter((t) => first[t]);
const reserve = universe.tops.filter((t) => !first[t]);
const second = Uint8Array.from(first);
const setTop = (alive, t, value) => {
  alive[t] = value;
  for (const child of children(t)) alive[child] = value;
};
const removed = aliveTops.filter((t) => thousandth(`removed ${keys[t]}`) === 999);
const added = [...reserve]
  .sort((x, y) => thousandth(`added ${keys[x]}`) - thousandth(`added ${keys[y]}`) || x - y)
  .slice(0, removed.length);
for (const t of removed) setTop(second, t, 0);
for (const t of added) setTop(second, t, 1);
/** Whether a file of the second org differs from the first in what it means: 8 in a thousand. */
const changedFile = (at) => thousandth(`changed ${at}`) < 8;

// The workspace of the command line, with the two orgs as sources.
const workspace = path.join(temporary, 'workspace');
fs.mkdirSync(workspace);
orglens(workspace, ['init']);
fs.appendFileSync(path.join(workspace, 'orglens.toml'), '\n[sources.a]\nkind = "org"\n\n[sources.b]\nkind = "org"\n');
const databaseFile = path.join(workspace, '.orglens', 'orglens.db');

const KIND = ['reads', 'writes', 'calls', 'reads', 'writes', 'references', 'uses-type', 'triggers-on', 'references'];
const ORIGIN = ['parser:apex', 'parser:flow', 'parser:xml', 'dependency-api'];

const store = openStore({ path: databaseFile, driver: nodeSqliteDriver });
const result = {
  factor,
  runs,
  node: process.version,
  sqlite: String(store.get('SELECT sqlite_version() AS v')?.v),
  snapshots: [],
};
const createdAt = new Date().toISOString();
const sources = {
  a: store.write(() => ensureSource(store, { name: 'a', kind: 'org', createdAt })),
  b: store.write(() => ensureSource(store, { name: 'b', kind: 'org', createdAt })),
};

/**
 * Writes a snapshot of an org: its files, and an analysis with the components and references of the generator, the
 * version of each changed. Returns the paths of its files with the hash of each.
 */
async function writeSnapshot(source, alive, differs, objectsDiffer) {
  const started = now();
  const at = new Date().toISOString();
  const snapshotId = store.write(() =>
    insertSnapshot(store, {
      sourceId: sources[source],
      status: 'complete',
      startedAt: at,
      finishedAt: at,
      engineVersion: 'bench',
      apiVersion: '61.0',
      orgId: null,
      gitCommit: null,
    }),
  );
  const version = new Uint16Array(N);
  const hashes = new Map();
  let bytes = 0;
  const put = (file, text) => {
    const content = Buffer.from(text);
    bytes += content.byteLength;
    hashes.set(file, createHash('sha256').update(content).digest('hex'));
    addSnapshotFile(store, snapshotId, file, content);
  };
  const labels = [];
  store.write(() => {
    for (const [file, text] of FIXED) put(file, text);
    for (const t of universe.tops) {
      if (!alive[t]) continue;
      if (type[t] === 'CustomLabel') {
        labels.push(t);
        continue;
      }
      const { files, changedParts } = filesOf(t, differs, objectsDiffer);
      for (const [file, text] of files) put(file, text);
      for (const component of changedParts) version[component] = 1;
    }
    const labelsChanged = differs(LABELS);
    put(LABELS, labelsFile(labels, labelsChanged));
    if (labelsChanged && labels.length > 0) version[labels[0]] = 1;
  });
  const filesIn = now() - started;

  const components = [];
  let references = 0;
  for (let i = 0; i < N; i++) {
    if (!alive[i]) continue;
    const from = [];
    for (let j = universe.srcStart[i]; j < universe.srcStart[i + 1]; j++) {
      const reference = universe.srcRefs[j];
      const target = universe.rdst[reference];
      const origin = ORIGIN[universe.rorigin[reference]];
      const confidence = universe.rconf[reference];
      from.push({
        from: keys[i],
        to: keys[target],
        toType: keys[target].slice(0, keys[target].indexOf(':')),
        toNameRaw: name[target],
        kind: KIND[universe.rkind[reference]],
        origin,
        confidence: confidence === 1 ? 'confirmed' : confidence === 0.5 ? 'possible' : 'probable',
        resolution: 'resolved',
        ...(origin === 'dependency-api'
          ? {}
          : { location: { file: definedIn[i], line: universe.rline[reference], column: 1 + (reference % 80) } }),
      });
    }
    references += from.length;
    components.push({
      key: keys[i],
      name: name[i],
      definition: { path: definedIn[i], contentHash: contentHash(universe, i, version[i]) },
      attrs: JSON.parse(universe.attrs(i)),
      references: from,
    });
  }
  // The files are resolved as an analysis resolves them, which keeps what they resolve into.
  const resolving = now();
  const resolution = await resolveComponents(snapshotTree(store, snapshotId), [''], null);
  const resolved = now() - resolving;
  const analysed = now();
  writeAnalysis(store, snapshotId, {
    engineVersion: engineVersion(),
    analysedAt: at,
    types: [],
    components,
    work: ORIGIN.map((origin) => ({ origin, components: components.length, failedFiles: 0 })),
    issues: [],
    resolution,
  });
  store.checkpoint();
  result.snapshots.push({
    snapshot: snapshotId,
    source,
    files: hashes.size,
    file_mb: megabytes(bytes),
    components: components.length,
    references,
    files_s: seconds(filesIn),
    resolve_s: seconds(resolved),
    resolved_components: resolution.components.length,
    analysis_s: seconds(now() - analysed),
    db_mb: megabytes(fs.statSync(databaseFile).size),
  });
  return { snapshotId, hashes };
}

const one = await writeSnapshot('a', first, () => false, false);
const two = await writeSnapshot('b', second, changedFile, false);
const three = await writeSnapshot('b', second, changedFile, true);
store.close();

/** How many files of the first snapshot the second holds otherwise, and how many only one of them holds. */
function filesThatDiffer(mine, theirs) {
  let changed = 0;
  let onlyFirst = 0;
  for (const [file, hash] of mine.hashes) {
    const other = theirs.hashes.get(file);
    if (other === undefined) onlyFirst += 1;
    else if (other !== hash) changed += 1;
  }
  const onlySecond = [...theirs.hashes.keys()].filter((file) => !mine.hashes.has(file)).length;
  return {
    changed,
    only_first: onlyFirst,
    only_second: onlySecond,
    percent: +((100 * (changed + onlyFirst + onlySecond)) / mine.hashes.size).toFixed(2),
  };
}

/** The comparison of `a` with a snapshot of `b`: in the engine, and as a command. */
async function measure(snapshot) {
  const side = { source: 'b', snapshot: snapshot.snapshotId };
  const engine = [];
  let report;
  for (let run = 0; run < runs; run++) {
    // A database that was just opened, as a command has it.
    const reader = openStore({ path: databaseFile, driver: nodeSqliteDriver, readOnly: true });
    try {
      const started = now();
      report = await compareOf(reader, { source: 'a' }, side);
      engine.push(now() - started);
    } finally {
      reader.close();
    }
  }
  const json = JSON.stringify(report);
  const sideText = `b@${String(snapshot.snapshotId)}`;
  const asJson = [];
  const asText = [];
  let jsonPeak = 0;
  let textPeak = 0;
  for (let run = 0; run < runs; run++) {
    const withJson = orglens(workspace, ['compare', 'a', sideText, '--json'], [0, 5]);
    asJson.push(withJson.milliseconds);
    jsonPeak = Math.max(jsonPeak, withJson.mebibytes);
    const withText = orglens(workspace, ['compare', 'a', sideText], [0, 5]);
    asText.push(withText.milliseconds);
    textPeak = Math.max(textPeak, withText.mebibytes);
  }
  const range = (times) => ({ least: seconds(Math.min(...times)), most: seconds(Math.max(...times)) });
  const totals = {
    same: 0,
    sameButForDefaults: 0,
    sameButForReferences: 0,
    changed: 0,
    added: 0,
    removed: 0,
    notRead: 0,
  };
  for (const counts of report.types) for (const count of Object.keys(totals)) totals[count] += counts[count];
  return {
    files: filesThatDiffer(one, snapshot),
    complete: report.complete,
    analysis: report.analysis,
    components: totals,
    by_type: Object.fromEntries(
      report.types.map(({ type: of, ...counts }) => [
        of,
        Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0)),
      ]),
    ),
    not_compared: report.notCompared.length,
    engine_s: range(engine),
    json_mb: megabytes(Buffer.byteLength(json)),
    command_json_s: range(asJson),
    command_json_peak_mib: jsonPeak,
    command_text_s: range(asText),
    command_text_peak_mib: textPeak,
  };
}

result.differ = { removed_tops: removed.length, added_tops: added.length };
result.one_percent = await measure(two);
result.objects = await measure(three);

/** The impact question about one component of the first org, as a command, with `--json` and as text. */
function impactCommand(i) {
  const asJson = [];
  const asText = [];
  let jsonPeak = 0;
  let textPeak = 0;
  const exits = new Set();
  let answer;
  let lines = 0;
  for (let run = 0; run < runs; run++) {
    const withJson = orglens(workspace, ['impact', keys[i], '--source', 'a', '--json'], [0, 5]);
    asJson.push(withJson.milliseconds);
    jsonPeak = Math.max(jsonPeak, withJson.mebibytes);
    exits.add(withJson.status);
    answer = withJson.stdout;
    const withText = orglens(workspace, ['impact', keys[i], '--source', 'a'], [0, 5]);
    asText.push(withText.milliseconds);
    textPeak = Math.max(textPeak, withText.mebibytes);
    exits.add(withText.status);
    lines = withText.stdout.split('\n').length - 1;
  }
  const report = JSON.parse(answer).data;
  const range = (times) => ({ least: seconds(Math.min(...times)), most: seconds(Math.max(...times)) });
  return {
    key: keys[i],
    exits: [...exits].sort((x, y) => x - y),
    results: report.results.length,
    deepest: report.results.at(-1)?.depth ?? 0,
    json_mb: megabytes(Buffer.byteLength(answer)),
    text_lines: lines,
    command_json_s: range(asJson),
    command_json_peak_mib: jsonPeak,
    command_text_s: range(asText),
    command_text_peak_mib: textPeak,
  };
}

if (targets) {
  let listed = 0;
  for (let i = 0; i < N; i++) if (first[i] && (parent[i] < 0 || type[i] === 'CustomField')) listed += 1;
  // The references of the generator from the first org, by the component they point at.
  const inbound = new Int32Array(N);
  for (let j = 0; j < universe.M; j++) if (first[universe.rsrc[j]]) inbound[universe.rdst[j]] += 1;
  // As bench/store.mjs chooses them: the hub is the first field with the most, the ordinary one the middle of the
  // fields something refers to, by how many do.
  const referred = universe.fields.filter((field) => first[field] && inbound[field] > 0);
  let hub = -1;
  for (const field of referred) if (hub < 0 || inbound[field] > inbound[hub]) hub = field;
  referred.sort((x, y) => inbound[x] - inbound[y] || x - y);
  const ordinary = referred[referred.length >> 1];
  result.targets = {
    listed,
    hub: { direct_inbound: inbound[hub], ...impactCommand(hub) },
    ordinary: { direct_inbound: inbound[ordinary], ...impactCommand(ordinary) },
  };
  const analysed = orglens(workspace, ['analyse', 'a', '--json'], [0, 5]);
  const { analysis, issues } = JSON.parse(analysed.stdout).data;
  const codes = {};
  for (const { code } of issues) codes[code] = (codes[code] ?? 0) + 1;
  result.targets.analyse = {
    exit: analysed.status,
    command_s: seconds(analysed.milliseconds),
    command_peak_mib: analysed.mebibytes,
    components: analysis.components,
    references: analysis.references,
    complete: analysis.complete,
    issues: codes,
  };
}

const text = JSON.stringify(result, null, 2);
if (outFile !== undefined) fs.writeFileSync(outFile, `${text}\n`);
console.log(text);
