/**
 * What a profile, a permission set, a muting permission set and a permission set group say (decision records 0105
 * and 0125).
 *
 * The first part runs on the fixture project and is measured with its answer key. The second runs on small files
 * that are written here, for what the fixture does not have: entries that give nothing, as an org writes them into
 * a profile retrieved with every component, standard tabs, page layouts and names that are no names.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { ACCESS } from '../src/extraction/permissions.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { key, Source, viaOf, xml } from './helpers/written-source.ts';

const ACCESS_TYPES = ['Profile', 'PermissionSet', 'MutingPermissionSet', 'PermissionSetGroup'];
const isAccessType = (component: string): boolean => ACCESS_TYPES.some((type) => component.startsWith(`${type}:`));

/** The references of the components of the four types. */
const ofAccess = (analysis: SourceAnalysis): Reference[] =>
  analysis.components.filter((one) => isAccessType(one.key)).flatMap((one) => one.references);

/**
 * A reference as `from file:line:column:kind:to via [access] muted`, the file without its folders, and a target that
 * does not resolve as its type and name as written, with `(unresolved)`.
 */
const said = (reference: Reference): string => {
  const { file = '', line = 0, column = 0 } = reference.location ?? {};
  const access = reference.attrs?.['access'];
  const to = reference.to ?? `${reference.toType}:${reference.toNameRaw} (${reference.resolution})`;
  return [
    `${reference.from} ${file.slice(file.lastIndexOf('/') + 1)}:${String(line)}:${String(column)}:${reference.kind}:${to} ${viaOf(reference)}`,
    ...(Array.isArray(access) ? [`[${access.join(', ')}]`] : []),
    ...(reference.attrs?.['muted'] === true ? ['muted'] : []),
  ].join(' ');
};

describe('the access components of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => isAccessType(one.from));
  let analysis: SourceAnalysis;

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components);
  });

  it('finds every reference of the key, at its place, with what it gives, and no other', () => {
    expect(keyed).toHaveLength(40);
    expect(keyed.every((one) => one.phase === 4 && !one.stretch && one.tier === 'confirmed')).toBe(true);
    const wanted = keyed.map((one) =>
      [
        `${one.from} ${one.id.slice(one.id.lastIndexOf('/') + 1)} ${one.via}`,
        ...(one.access.length === 0 ? [] : [`[${one.access.join(', ')}]`]),
        ...(one.muted ? ['muted'] : []),
      ].join(' '),
    );
    expect(ofAccess(analysis).map(said).sort()).toEqual(wanted.sort());
  });

  it('gives each reference the origin of the reader of XML, and calls a standard target external', () => {
    for (const reference of ofAccess(analysis)) {
      const standard = reference.to !== null && answers.standard.includes(reference.to);
      expect(reference, said(reference)).toMatchObject({
        origin: 'parser:xml',
        confidence: 'confirmed',
        resolution: standard ? 'external' : 'resolved',
      });
    }
    expect(
      ofAccess(analysis)
        .filter((one) => one.resolution === 'external')
        .map((one) => one.to),
    ).toEqual(['CustomField:account.industry', 'CustomObject:account']);
  });

  it('keeps the user permissions of the profile, raises no issue, and reads the four types', () => {
    const attrs = (type: string, name: string): unknown =>
      analysis.components.find((one) => one.key === key(type, name))?.attrs;
    expect(attrs('Profile', 'Billing_Clerk')).toEqual({
      userPermissions: [
        'ActivitiesAccess',
        'AllowViewKnowledge',
        'ChatterInternalUser',
        'LightningConsoleAllowedForUser',
        'ViewHelpLink',
      ],
    });
    expect(attrs('PermissionSet', 'Invoice_Manager')).toEqual({});
    expect(attrs('PermissionSetGroup', 'Billing_Team')).toEqual({});
    expect(attrs('MutingPermissionSet', 'Invoice_No_Create')).toEqual({});
    expect(analysis.issues.filter((one) => isAccessType(String(one.componentKey)))).toEqual([]);
    for (const type of ACCESS_TYPES) expect(analysis.types).toContain(type);
  });

  it('writes what a grant gives in the order of the answer key', () => {
    // The key checks its own lists against its own order, which is this one.
    expect(ACCESS).toEqual([
      'create',
      'read',
      'edit',
      'delete',
      'view-all',
      'modify-all',
      'view-all-fields',
      'visible',
      'available',
      'default',
      'default-on',
      'default-off',
    ]);
  });
});

/** A source with one profile, one permission set, one muting permission set and one group. */
function written(profile: string[], permissionSet: string[] = [], muting: string[] = [], group: string[] = []): Source {
  const source = new Source();
  const add = (folder: string, suffix: string, type: string, name: string, lines: string[]): void => {
    const path = source.file(`${folder}/${name}.${suffix}-meta.xml`, xml(type, ...lines));
    source.listed.push({ type, fullName: name, files: [path] });
  };
  add('profiles', 'profile', 'Profile', 'P', profile);
  add('permissionsets', 'permissionset', 'PermissionSet', 'S', permissionSet);
  add('mutingpermissionsets', 'mutingpermissionset', 'MutingPermissionSet', 'M', muting);
  add('permissionsetgroups', 'permissionsetgroup', 'PermissionSetGroup', 'G', group);
  source.object('Invoice__c', '<label>Invoice</label>');
  source.field('Invoice__c', 'Amount__c', '<type>Currency</type>');
  return source;
}

/** An entry of an object with these flags true and the others false. */
const objectEntry = (object: string, ...flags: string[]): string =>
  [
    '<objectPermissions>',
    ...[
      'allowCreate',
      'allowDelete',
      'allowEdit',
      'allowRead',
      'modifyAllRecords',
      'viewAllFields',
      'viewAllRecords',
    ].map((flag) => `<${flag}>${String(flags.includes(flag))}</${flag}>`),
    `<object>${object}</object>`,
    '</objectPermissions>',
  ].join('');

describe('a profile, a permission set, a muting permission set and a group', () => {
  it('gives no reference for an entry that gives nothing, as an org writes them into a profile', () => {
    const source = written([
      '<applicationVisibilities><application>Billing</application><default>false</default><visible>false</visible></applicationVisibilities>',
      '<classAccesses><apexClass>Unused</apexClass><enabled>false</enabled></classAccesses>',
      '<customPermissions><enabled>false</enabled><name>Approve</name></customPermissions>',
      '<fieldPermissions><editable>false</editable><field>Invoice__c.Amount__c</field><readable>false</readable></fieldPermissions>',
      '<flowAccesses><enabled>false</enabled><flow>F</flow></flowAccesses>',
      objectEntry('Invoice__c'),
      '<pageAccesses><apexPage>Page</apexPage><enabled>false</enabled></pageAccesses>',
      '<recordTypeVisibilities><default>false</default><recordType>Invoice__c.Credit</recordType><visible>false</visible></recordTypeVisibilities>',
      '<tabVisibilities><tab>Invoice__c</tab><visibility>Hidden</visibility></tabVisibilities>',
      '<userPermissions><enabled>false</enabled><name>ViewAllData</name></userPermissions>',
    ]);
    const analysis = analyseSource(source.tree, source.listed);
    expect(ofAccess(analysis)).toEqual([]);
    expect(analysis.components.find((one) => one.key === key('Profile', 'P'))?.attrs).toEqual({});
    expect(analysis.issues).toEqual([]);
  });

  it('reads every kind of entry that gives access, with what it gives', () => {
    const source = written(
      [
        '<applicationVisibilities><application>Billing</application><default>true</default><visible>true</visible></applicationVisibilities>',
        '<customSettingAccesses><enabled>true</enabled><name>Settings__c</name></customSettingAccesses>',
        objectEntry('Invoice__c', 'allowRead', 'viewAllRecords'),
        objectEntry(
          'Account',
          'allowRead',
          'allowEdit',
          'allowDelete',
          'allowCreate',
          'modifyAllRecords',
          'viewAllRecords',
          'viewAllFields',
        ),
        '<tabVisibilities><tab>Invoice__c</tab><visibility>DefaultOff</visibility></tabVisibilities>',
        '<userPermissions><enabled>true</enabled><name>ViewAllData</name></userPermissions>',
        '<userPermissions><enabled>false</enabled><name>ModifyAllData</name></userPermissions>',
        '<userPermissions><enabled>true</enabled><name>ApiEnabled</name></userPermissions>',
      ],
      [
        '<fieldPermissions><editable>true</editable><field>Invoice__c.Amount__c</field><readable>false</readable></fieldPermissions>',
        '<tabSettings><tab>Invoice__c</tab><visibility>None</visibility></tabSettings>',
        '<tabSettings><tab>Other__c</tab><visibility>Visible</visibility></tabSettings>',
      ],
      [
        objectEntry('Invoice__c', 'allowDelete'),
        '<fieldPermissions><editable>true</editable><field>Invoice__c.Amount__c</field><readable>false</readable></fieldPermissions>',
      ],
      [
        '<mutingPermissionSets>M</mutingPermissionSets>',
        '<permissionSets>S</permissionSets>',
        '<permissionSets>Missing</permissionSets>',
      ],
    );
    const analysis = analyseSource(source.tree, source.listed);
    expect(ofAccess(analysis).map(said)).toEqual([
      'MutingPermissionSet:m M.mutingpermissionset-meta.xml:3:267:grants:CustomObject:invoice__c permission [delete] muted',
      'MutingPermissionSet:m M.mutingpermissionset-meta.xml:4:66:grants:CustomField:invoice__c.amount__c permission [edit] muted',
      'PermissionSet:s S.permissionset-meta.xml:3:66:grants:CustomField:invoice__c.amount__c permission [edit]',
      'PermissionSet:s S.permissionset-meta.xml:5:23:grants:CustomTab:Other__c (unresolved) permission [visible]',
      'PermissionSetGroup:g G.permissionsetgroup-meta.xml:3:27:references:MutingPermissionSet:m group',
      'PermissionSetGroup:g G.permissionsetgroup-meta.xml:4:21:references:PermissionSet:s group',
      'PermissionSetGroup:g G.permissionsetgroup-meta.xml:5:21:references:PermissionSet:Missing (unresolved) group',
      'Profile:p P.profile-meta.xml:3:43:grants:CustomApplication:Billing (unresolved) permission [visible, default]',
      'Profile:p P.profile-meta.xml:4:57:grants:CustomObject:Settings__c (unresolved) permission',
      'Profile:p P.profile-meta.xml:5:266:grants:CustomObject:invoice__c permission [read, view-all]',
      'Profile:p P.profile-meta.xml:6:261:grants:CustomObject:account permission [create, read, edit, delete, view-all, modify-all, view-all-fields]',
      'Profile:p P.profile-meta.xml:7:27:grants:CustomTab:Invoice__c (unresolved) permission [default-off]',
    ]);
    expect(analysis.components.find((one) => one.key === key('Profile', 'P'))?.attrs).toEqual({
      userPermissions: ['ViewAllData', 'ApiEnabled'],
    });
    // A name the snapshot does not hold is a reference all the same, which does not resolve: also the tab of an
    // object, whose suffix is no prefix of a package. A tab of a package is external, the tab of an object of a
    // package as well as the tab of a page or of a web address, whose name has no suffix.
    const ofPackage = written([
      '<tabVisibilities><tab>ns__Other__c</tab><visibility>Visible</visibility></tabVisibilities>',
      '<tabVisibilities><tab>ns__Settings</tab><visibility>Visible</visibility></tabVisibilities>',
      '<tabVisibilities><tab>External__x</tab><visibility>Visible</visibility></tabVisibilities>',
    ]);
    expect(ofAccess(analyseSource(ofPackage.tree, ofPackage.listed)).map(said)).toEqual([
      'Profile:p P.profile-meta.xml:3:27:grants:CustomTab:ns__other__c permission [visible]',
      'Profile:p P.profile-meta.xml:4:27:grants:CustomTab:ns__settings permission [visible]',
      'Profile:p P.profile-meta.xml:5:27:grants:CustomTab:External__x (unresolved) permission [visible]',
    ]);
  });

  it('reads a page layout as its name alone, of a package where its object or its own name is, and gives nothing for a standard tab', () => {
    const source = written([
      '<layoutAssignments><layout>Invoice__c-Invoice Layout</layout></layoutAssignments>',
      '<layoutAssignments><layout>Invoice__c-Credit Layout</layout><recordType>Invoice__c.Credit</recordType></layoutAssignments>',
      '<tabVisibilities><tab>standard-Account</tab><visibility>DefaultOn</visibility></tabVisibilities>',
      '<layoutAssignments><layout>ns__Order__c-Order Layout</layout></layoutAssignments>',
      '<layoutAssignments><layout>Account-ns__Account Layout</layout></layoutAssignments>',
    ]);
    const analysis = analyseSource(source.tree, source.listed);
    expect(
      ofAccess(analysis).map((one) => `${one.kind} ${one.toType} ${one.toNameRaw} ${viaOf(one)} ${one.resolution}`),
    ).toEqual([
      'references Layout Invoice__c-Invoice Layout layout unresolved',
      'references Layout Invoice__c-Credit Layout layout unresolved',
      'references Layout ns__Order__c-Order Layout layout external',
      'references Layout Account-ns__Account Layout layout external',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('does not read a page layout whose name is not built as the name of a layout (decision record 0127)', () => {
    const source = written([
      '<layoutAssignments><layout>Case-Case %28Support%29 Layout</layout></layoutAssignments>',
      '<layoutAssignments><layout>Account-%%%NAMESPACE%%%Organization Layout</layout></layoutAssignments>',
      '<layoutAssignments><layout>%%%NAMESPACE%%%Program__c-Program Layout</layout></layoutAssignments>',
      '<layoutAssignments><layout>Invoice Layout</layout></layoutAssignments>',
      '<layoutAssignments><layout>Invoice__c-100% Layout</layout></layoutAssignments>',
    ]);
    const analysis = analyseSource(source.tree, source.listed);
    // A character the Metadata API writes as `%` and two hexadecimal digits stays in the name.
    expect(ofAccess(analysis).map((one) => `${one.toType} ${one.toNameRaw} ${viaOf(one)}`)).toEqual([
      'Layout Case-Case %28Support%29 Layout layout',
    ]);
    // A token of a build tool, a name without its object and a `%` that encodes nothing are not read, and say so.
    expect(analysis.issues.map((one) => `${one.code} ${JSON.stringify(one.details?.['line'])}`)).toEqual([
      'NAME_NOT_READ 4',
      'NAME_NOT_READ 5',
      'NAME_NOT_READ 6',
      'NAME_NOT_READ 7',
    ]);
  });

  it('reads what overrides an action for the users of a profile, and the flow and the page of a login flow', () => {
    const source = written([
      '<loginFlows><flow>Verify_Device</flow><flowType>UI</flowType><friendlyName>Verify</friendlyName><uiLoginFlowType>VisualWorkflow</uiLoginFlowType></loginFlows>',
      '<loginFlows><flowType>UI</flowType><friendlyName>Terms</friendlyName><uiLoginFlowType>VisualForce</uiLoginFlowType><vfFlowPage>Terms</vfFlowPage></loginFlows>',
      '<profileActionOverrides><actionName>View</actionName><content>Invoice_Record_Page</content><formFactor>Large</formFactor><pageOrSobjectType>Invoice__c</pageOrSobjectType><type>Flexipage</type></profileActionOverrides>',
      '<profileActionOverrides><actionName>Tab</actionName><formFactor>Large</formFactor><pageOrSobjectType>standard-home</pageOrSobjectType><type>Default</type></profileActionOverrides>',
      '<profileActionOverrides><actionName>View</actionName><content>X</content><formFactor>Large</formFactor><pageOrSobjectType>Account</pageOrSobjectType><type>Unknown</type></profileActionOverrides>',
    ]);
    const analysis = analyseSource(source.tree, source.listed);
    expect(ofAccess(analysis).map((one) => `${one.kind} ${one.toType} ${one.toNameRaw} ${viaOf(one)}`)).toEqual([
      'references Flow Verify_Device login-flow',
      'references ApexPage Terms login-flow',
      'references FlexiPage Invoice_Record_Page action-override',
    ]);
    // An override of a type that is not known is not read, as of an object.
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${String(one.componentKey)}`)).toEqual([
      'warning NAME_NOT_READ Profile:p',
    ]);
  });

  it('keeps the user permissions a muting permission set takes away under a name of their own', () => {
    const source = written(
      [],
      ['<userPermissions><enabled>true</enabled><name>ExportReport</name></userPermissions>'],
      [
        '<userPermissions><enabled>true</enabled><name>ExportReport</name></userPermissions>',
        '<userPermissions><enabled>false</enabled><name>ViewSetup</name></userPermissions>',
      ],
    );
    const attrs = (type: string, name: string): unknown =>
      analyseSource(source.tree, source.listed).components.find((one) => one.key === key(type, name))?.attrs;
    expect(attrs('PermissionSet', 'S')).toEqual({ userPermissions: ['ExportReport'] });
    expect(attrs('MutingPermissionSet', 'M')).toEqual({ mutedUserPermissions: ['ExportReport'] });
  });

  it('says that a field or a record type without its object is not read', () => {
    const source = written([
      '<fieldPermissions><editable>false</editable><field>Amount__c</field><readable>true</readable></fieldPermissions>',
      '<recordTypeVisibilities><recordType>Credit</recordType><visible>true</visible></recordTypeVisibilities>',
      '<fieldPermissions><editable>false</editable><field>Invoice__c.Amount__c</field><readable>true</readable></fieldPermissions>',
    ]);
    const analysis = analyseSource(source.tree, source.listed);
    expect(ofAccess(analysis).map(said)).toEqual([
      'Profile:p P.profile-meta.xml:5:67:grants:CustomField:invoice__c.amount__c permission [read]',
    ]);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${String(one.componentKey)}`)).toEqual([
      'warning NAME_NOT_READ Profile:p',
      'warning NAME_NOT_READ Profile:p',
    ]);
  });
});
