/**
 * The logic tier: the types a snapshot of an org is judged by (`core/tiers.ts`, decision records 0046 and 0068).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RegistryAccess } from '@salesforce/source-deploy-retrieve';
import { describe, expect, it } from 'vitest';
import { logicTierTypes, tierOf, tierOfAny } from '../src/core/tiers.ts';
import { parseKey } from '../src/core/keys.ts';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';

describe('the logic tier', () => {
  it('is the list of record 0004 with the types records 0038, 0068, 0077, 0096, 0125, 0160, 0198 and 0228 add', () => {
    expect(logicTierTypes()).toEqual([
      'ApexClass',
      'ApexComponent',
      'ApexPage',
      'ApexTrigger',
      'AuraDefinitionBundle',
      'CustomApplication',
      'CustomField',
      'CustomLabel',
      'CustomLabels',
      'CustomMetadata',
      'CustomObject',
      'CustomPermission',
      'EmailTemplate',
      'FieldSet',
      'Flow',
      'GlobalValueSet',
      'Layout',
      'LightningComponentBundle',
      'MutingPermissionSet',
      'NamedCredential',
      'PermissionSet',
      'PermissionSetGroup',
      'Profile',
      'QuickAction',
      'RecordType',
      'ReportType',
      'ValidationRule',
      'Workflow',
      'WorkflowAlert',
      'WorkflowFieldUpdate',
      'WorkflowOutboundMessage',
      'WorkflowRule',
      'WorkflowTask',
    ]);
  });

  it('holds every type the analysis reads', () => {
    // Every type that has an analyser counts for the judgement of a snapshot (decision record 0058). The core
    // knows no analyser, so the list names them, and this test fails when an analyser reads a type it lacks.
    const nothing = {
      files: [],
      read: (path: string): Uint8Array => {
        throw new Error(`The tree holds no file, and ${path} was asked for.`);
      },
    };
    const { types, readInPart } = analyseSource(nothing, []);
    const read = [...types, ...readInPart];
    expect(read).toContain('WorkflowTask');
    expect(readInPart).toEqual(['ApexComponent', 'ApexPage', 'AuraDefinitionBundle', 'LightningComponentBundle']);
    expect(read.filter((type) => tierOf(type) !== 'logic')).toEqual([]);
  });

  it('holds the type of every component of the fixture project that the analysis gives a reference', async () => {
    // A component with a reference is one an analyser read, whatever the lists of the analysis say.
    const tree = readFolders(join(FIXTURES_DIR, loadAnswerKey().project), ['force-app']).tree;
    const { components } = await resolveComponents(tree, ['force-app']);
    const analysis = analyseSource(tree, components, { apex: await loadApexReader() });
    const read = new Set(
      analysis.components.filter((one) => one.references.length > 0).map((one) => parseKey(one.key).type),
    );
    expect([...read]).toContain('ApexPage');
    expect([...read].filter((type) => tierOf(type) !== 'logic')).toEqual([]);
  });

  it('holds only names the Salesforce library knows as metadata types', () => {
    const registry = new RegistryAccess();
    for (const type of logicTierTypes()) expect(registry.getTypeByName(type).name).toBe(type);
  });

  it('is written out in the documentation of the command line, type by type', () => {
    const documented = readFileSync(join(FIXTURES_DIR, '..', 'docs', 'cli.md'), 'utf8');
    const list = /The types of the logic tier are:\n\n((?:\s*`[A-Za-z]+`[,.])+)/.exec(documented)?.[1] ?? '';
    expect([...list.matchAll(/`([A-Za-z]+)`/g)].map((match) => match[1])).toEqual(logicTierTypes());
  });

  it('takes a type by its own name, also a part of an object', () => {
    expect(tierOf('CustomObject')).toBe('logic');
    expect(tierOf('ValidationRule')).toBe('logic');
    // A list view is a part of an object and is not named in the list.
    expect(tierOf('ListView')).toBe('other');
    expect(tierOf('Report')).toBe('other');
    expect(tierOf('customobject')).toBe('other');
    // The maintainer chose that a missing folder of email templates stays a warning (decision record 0077).
    expect(tierOf('EmailTemplate')).toBe('logic');
    expect(tierOf('EmailFolder')).toBe('other');
    // A Visualforce page is read, and a Visualforce component as a page since decision record 0198 (decision records
    // 0079 and 0096).
    expect(tierOf('ApexPage')).toBe('logic');
    expect(tierOf('ApexComponent')).toBe('logic');
  });

  it('counts what can be of a type of the tier, and what nothing tells the type of, against the tier', () => {
    expect(tierOfAny([])).toBe('logic');
    expect(tierOfAny(['Report', 'ReportFolder'])).toBe('other');
    expect(tierOfAny(['Report', 'ApexClass'])).toBe('logic');
    expect(tierOfAny(['ApexClass'])).toBe('logic');
  });
});
