/**
 * The table of what the components of a type can name (decision record 0073), held against the types of the
 * Metadata API as the pinned `@jsforce/jsforce-node` declares them, and the rule an answer applies with it.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { RegistryAccess } from '@salesforce/source-deploy-retrieve';
import { describe, expect, it } from 'vitest';
import { namingTypes, WHAT_A_TYPE_CAN_NAME, WHAT_IS_NOT_READ_CAN_NAME } from '../src/engines/can-name.ts';
import { analyseSource } from '../src/extraction/analyse.ts';

const require = createRequire(import.meta.url);
const SCHEMA = readFileSync(require.resolve('@jsforce/jsforce-node/lib/api/metadata/schema.d.ts'), 'utf8');
/**
 * The version of the library. The table and decision record 0073 name 3.13.1, whose schema is the same file as that
 * of the version pinned here, byte for byte.
 */
const LIBRARY = JSON.parse(readFileSync(require.resolve('@jsforce/jsforce-node/package.json'), 'utf8')) as {
  readonly version: string;
};

const NOTHING = {
  files: [],
  read: (path: string): Uint8Array => {
    throw new Error(`The tree holds no file, and ${path} was asked for.`);
  },
};
/** The types an analysis reads, and those it reads in part. */
const { types: ANALYSED, readInPart: READ_IN_PART } = analyseSource(NOTHING, []);

interface Declared {
  readonly bases: readonly string[];
  readonly fields: ReadonlyMap<string, string>;
}

/** Every type of the schema: `export type Name = Base & Other & { field?: Type | null | undefined; ... };`. */
function declaredTypes(text: string): Map<string, Declared> {
  const types = new Map<string, Declared>();
  for (const match of text.matchAll(/^export type (\w+) = ([\s\S]*?);\n(?=export |$)/gm)) {
    const [, name = '', body = ''] = match;
    const open = body.indexOf('{');
    const head = open === -1 ? body : body.slice(0, open);
    const fields = new Map<string, string>();
    if (open !== -1) {
      for (const field of body.slice(open).matchAll(/^\s+(\w+)\??: ([^;]+);$/gm)) {
        fields.set(field[1] ?? '', field[2] ?? '');
      }
    }
    const bases = head
      .split('&')
      .map((one) => one.trim())
      .filter((one) => one !== '');
    types.set(name, { bases, fields });
  }
  return types;
}

const DECLARED = declaredTypes(SCHEMA);

/** The paths of every field of a type, of the types it is built on and of the types of its fields. */
function pathsOf(name: string, prefix = '', seen: ReadonlySet<string> = new Set()): string[] {
  const type = DECLARED.get(name);
  if (type === undefined) throw new Error(`The schema declares no type ${name}`);
  const paths: string[] = [];
  for (const base of type.bases) if (DECLARED.has(base)) paths.push(...pathsOf(base, prefix, seen));
  for (const [field, declared] of type.fields) {
    const path = `${prefix}${field}`;
    paths.push(path);
    const inner = declared
      .replace(/\| null|\| undefined/g, '')
      .replace(/\[\]/g, '')
      .trim();
    if (DECLARED.has(inner) && !seen.has(inner)) paths.push(...pathsOf(inner, `${path}.`, new Set([...seen, inner])));
  }
  return paths;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

describe('the table of what a type can name', () => {
  it('reads the schema of the library, as a control', () => {
    expect(LIBRARY.version).toBe('3.13.4');
    expect(DECLARED.size).toBe(SCHEMA.match(/^export type /gm)?.length);
    expect(pathsOf('SharingReason')).toEqual(['fullName', 'label']);
    expect(pathsOf('ReportFolder')).toContain('folderShares.sharedTo');
  });

  it('has the fields of each type as the pinned library declares them', () => {
    for (const [type, line] of WHAT_A_TYPE_CAN_NAME) {
      expect([type, [...new Set(pathsOf(type))].sort(byCodeUnit)]).toEqual([type, line.fields]);
    }
  });

  it('names only types the Salesforce library knows, sorted, and no type the analysis reads', () => {
    const registry = new RegistryAccess();
    const analysed = new Set(ANALYSED);
    expect(analysed.has('CustomField')).toBe(true);
    for (const [type, line] of WHAT_A_TYPE_CAN_NAME) {
      expect(registry.getTypeByName(type).name).toBe(type);
      for (const named of line.names) expect(registry.getTypeByName(named).name).toBe(named);
      expect(line.names).toEqual([...new Set(line.names)].sort(byCodeUnit));
      // A line for a type that is analysed would say nothing: such a type is never among those not covered. One
      // for a type read in part would not be read: the table of what is not read of it is.
      expect([type, analysed.has(type), READ_IN_PART.includes(type)]).toEqual([type, false, false]);
      expect(line.why).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('has a line of what is not read for each type an analysis reads in part, and for no other', () => {
    const registry = new RegistryAccess();
    expect(READ_IN_PART).toEqual(['ApexComponent', 'ApexPage', 'AuraDefinitionBundle', 'LightningComponentBundle']);
    expect([...WHAT_IS_NOT_READ_CAN_NAME.keys()].sort(byCodeUnit)).toEqual(READ_IN_PART);
    for (const [type, line] of WHAT_IS_NOT_READ_CAN_NAME) {
      for (const named of line.names) expect(registry.getTypeByName(named).name).toBe(named);
      expect(line.names).toEqual([...new Set(line.names)].sort(byCodeUnit));
      expect(line.why).toMatch(/^[A-Z].*\.$/);
      expect(line.names.length).toBeGreaterThan(0);
      expect(ANALYSED.includes(type)).toBe(false);
    }
  });
});

describe('the types an answer about what refers to a component does not cover', () => {
  const gaps = (...types: string[]): { type: string }[] => types.map((type) => ({ type }));
  const field = ['CustomField'];

  it('leaves out a type whose components can name nothing of the answer', () => {
    expect(namingTypes(gaps('ApexClass', 'CustomLabel', 'CustomLabels', 'GlobalValueSet'), field, ANALYSED)).toEqual(
      gaps('ApexClass'),
    );
  });

  it('keeps a type the table does not know, and one whose components can name a type of the answer', () => {
    expect(
      namingTypes(gaps('ApexTestSuite', 'CustomLabels', 'FlexiPage'), ['ApexClass', 'CustomField'], ANALYSED),
    ).toEqual(gaps('ApexTestSuite', 'FlexiPage'));
    expect(namingTypes(gaps('CustomLabels'), ['CustomLabel'], ANALYSED)).toEqual(gaps('CustomLabels'));
  });

  it('keeps a type whose components can name one that stays, in any order of the list', () => {
    // A suite names a class, which is not analysed and may refer to the field. A group names permission sets.
    expect(namingTypes(gaps('ApexTestSuite', 'ApexClass'), field, ANALYSED)).toEqual(
      gaps('ApexTestSuite', 'ApexClass'),
    );
    expect(namingTypes(gaps('PermissionSetGroup', 'PermissionSet'), field, ANALYSED)).toEqual(
      gaps('PermissionSetGroup', 'PermissionSet'),
    );
    // A letterhead names a document, and a document names its folder: not the document asked about.
    expect(namingTypes(gaps('Letterhead', 'Document', 'DocumentFolder'), field, ANALYSED)).toEqual([]);
    expect(namingTypes(gaps('Letterhead', 'Document'), ['Document'], ANALYSED)).toEqual(gaps('Letterhead'));
    expect(namingTypes(gaps('Letterhead', 'Document', 'DocumentFolder'), ['DocumentFolder'], ANALYSED)).toEqual(
      gaps('Letterhead', 'Document', 'DocumentFolder'),
    );
  });

  it('does not keep a type for naming its own type, unless that type is of the answer', () => {
    expect(namingTypes(gaps('CustomPermission'), field, ANALYSED)).toEqual([]);
    expect(namingTypes(gaps('CustomPermission'), ['CustomPermission'], ANALYSED)).toEqual(gaps('CustomPermission'));
    // A folder of reports or dashboards can lie in another of its type.
    const folders = gaps('DashboardFolder', 'DocumentFolder', 'EmailFolder', 'ReportFolder');
    for (const { type } of folders) expect(namingTypes(folders, [type], ANALYSED)).toEqual(gaps(type));
    expect(namingTypes(folders, field, ANALYSED)).toEqual([]);
  });

  it('keeps a type that names an analysed type once another type stays, in any order of the list', () => {
    // A reason names its object. An object that is no result can name a page that refers to the field.
    expect(namingTypes(gaps('SharingReason'), field, ANALYSED)).toEqual([]);
    expect(namingTypes(gaps('SharingReason', 'CustomLabels'), field, ANALYSED)).toEqual([]);
    expect(namingTypes(gaps('SharingReason', 'ApexPage'), field, ANALYSED)).toEqual(gaps('SharingReason', 'ApexPage'));
    expect(namingTypes(gaps('ApexPage', 'SharingReason'), field, ANALYSED)).toEqual(gaps('ApexPage', 'SharingReason'));
    expect(namingTypes(gaps('SharingReason'), ['CustomField', 'CustomObject'], ANALYSED)).toEqual(
      gaps('SharingReason'),
    );
    // What is not analysed does not join the answer for that: a custom permission names one of its own type.
    expect(namingTypes(gaps('CustomPermission', 'ApexPage'), field, ANALYSED)).toEqual(gaps('ApexPage'));
    expect(namingTypes(gaps('SharingReason', 'ApexPage'), field, [])).toEqual(gaps('ApexPage'));
    expect(namingTypes(gaps('SharingReason', 'ApexPage'), field, new Set(['CustomObject']))).toEqual(
      gaps('SharingReason', 'ApexPage'),
    );
  });

  it('keeps the asset files for an answer that holds an email template (decision record 0229)', () => {
    // The metadata of an asset file lists the email templates it is related to, by the documentation of the Metadata
    // API and by no field the library declares. So the asset files stay where the answer is about a template or
    // holds one, as the answer about a field that a template shows does.
    expect(WHAT_A_TYPE_CAN_NAME.get('ContentAsset')?.names).toContain('EmailTemplate');
    expect(namingTypes(gaps('ContentAsset'), ['EmailTemplate'], ANALYSED)).toEqual(gaps('ContentAsset'));
    expect(namingTypes(gaps('ContentAsset'), ['CustomField', 'EmailTemplate'], ANALYSED)).toEqual(gaps('ContentAsset'));
    expect(namingTypes(gaps('ContentAsset'), field, ANALYSED)).toEqual([]);
    // An email template is analysed, so they stay as well once another type stays.
    expect(namingTypes(gaps('ContentAsset', 'ApexPage'), field, ANALYSED)).toEqual(gaps('ContentAsset', 'ApexPage'));
    expect(namingTypes(gaps('ContentAsset', 'ApexPage'), field, [])).toEqual(gaps('ApexPage'));
  });

  it('looks a type read in part up in the table of what is not read of it', () => {
    const inPart = (...types: string[]): { type: string; readInPart: boolean }[] =>
      types.map((type) => ({ type, readInPart: true }));
    // An expression of a template of a Lightning web component can name a field, and the file of metadata of its
    // bundle a class. A component names a label by an import, which is read, and it cannot name a trigger.
    for (const named of [field, ['ApexClass']]) {
      expect(namingTypes(inPart('LightningComponentBundle'), named, ANALYSED)).toEqual(
        inPart('LightningComponentBundle'),
      );
    }
    expect(namingTypes(inPart('LightningComponentBundle'), ['CustomLabel'], ANALYSED)).toEqual([]);
    // A component names a message channel by an import too, which an analysis of an earlier version did not read, and
    // the table is that of the version that answers (decision record 0191).
    expect(namingTypes(inPart('LightningComponentBundle'), ['LightningMessageChannel'], ANALYSED)).toEqual(
      inPart('LightningComponentBundle'),
    );
    expect(namingTypes(inPart('LightningComponentBundle'), ['ApexTrigger'], ANALYSED)).toEqual([]);
    // A merge field of a page can name a method, a label, a permission and a field set.
    for (const named of ['ApexClass', 'CustomLabel', 'CustomPermission', 'FieldSet']) {
      expect(namingTypes(inPart('ApexPage'), [named], ANALYSED), named).toEqual(inPart('ApexPage'));
    }
    // The JavaScript of an Aura component can name the quick action it opens.
    expect(namingTypes(inPart('AuraDefinitionBundle'), ['QuickAction'], ANALYSED)).toEqual(
      inPart('AuraDefinitionBundle'),
    );
    // The table of what a type can name has no line for a page: an entry that is not read in part stays.
    expect(namingTypes(gaps('ApexPage'), ['GlobalValueSet'], [])).toEqual(gaps('ApexPage'));
    expect(namingTypes(inPart('ApexPage'), ['GlobalValueSet'], [])).toEqual([]);
  });

  it('keeps a type read in part once another type stays, since what is read of it can refer through that', () => {
    const inPart = (...types: string[]): { type: string; readInPart: boolean }[] =>
      types.map((type) => ({ type, readInPart: true }));
    // The page stays for a label. A Lightning web component that is no result can hold another, which may be read in
    // part as well: the types read in part are among those that can refer through a type that stays.
    const both = inPart('ApexPage', 'LightningComponentBundle');
    expect(namingTypes(both, ['CustomLabel'], [])).toEqual(inPart('ApexPage'));
    expect(namingTypes(both, ['CustomLabel'], ['LightningComponentBundle'])).toEqual(both);
  });

  it('leaves the entries as they are', () => {
    const entry = { type: 'ApexClass', listed: 2, retrieved: 1, listing: 'ok' };
    expect(namingTypes([entry], [], [])).toEqual([entry]);
    expect(namingTypes([entry], [], [])[0]).toBe(entry);
  });
});
