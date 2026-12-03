/**
 * The access one snapshot gives and another does not (decision record 0132).
 *
 * The commits of the history of the fixture project (`fixtures/history`) that change, add or delete profiles, permission
 * sets, muting permission sets and groups are held against their parents, and what the comparison says of the access is
 * a golden file, which a person reviews against the history. The cases the history does not hold, such as a snapshot of
 * an org that writes an entry for every component, are written for the engine alone.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import type { JsonValue } from '../src/core/errors.ts';
import type { ComponentKey } from '../src/core/keys.ts';
import { accessChanges, type AccessSide } from '../src/engines/access-changes.ts';
import type { GraphComponent, GraphReference, SnapshotGraph } from '../src/store/graph.ts';
import { readHistory, writeHistory } from './helpers/fixture-history.ts';
import { tempDirs } from './helpers/store.ts';

const temp = tempDirs();
const history = readHistory();

describe('the access of the commits of the history of the fixture project', () => {
  let workspace: Workspace;
  const snapshots = new Map<string, number>();

  beforeAll(async () => {
    const root = temp.next();
    writeHistory(join(root, 'project'));
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n',
    );
    workspace = await openWorkspace({ root, env: {} });
    for (const name of ['base', ...history.map((commit) => commit.name)]) {
      const taken = await workspace.snapshot('project', { ref: name === 'base' ? 'main' : name });
      snapshots.set(name, taken.snapshot.id);
    }
  }, 300_000);
  afterAll(temp.cleanUp);

  it.each(history.map((commit) => [commit.name, commit.parent] as const))(
    'says what the commit %s gives and takes away of access',
    async (name, parent) => {
      const report = await workspace.compare(
        { source: 'project', snapshot: snapshots.get(parent) },
        { source: 'project', snapshot: snapshots.get(name) },
        { access: true },
      );
      await expect(`${JSON.stringify(report.access, null, 2)}\n`).toMatchFileSnapshot(
        `./golden/access-changes/${name}.json`,
      );
    },
  );
});

/** A holder as a test writes it: its grants by component, with their access, and its attributes. */
interface Written {
  readonly grants?: Readonly<Record<string, readonly string[] | null>>;
  readonly holds?: readonly string[];
  readonly attrs?: Readonly<Record<string, JsonValue>>;
}

/**
 * A graph of the components and the references the engine reads: the holders with their grants, and the groups with
 * the sets they hold. A grant listed twice under one key is written as two references.
 */
function graphOf(holders: Readonly<Record<string, Written>>, twice: readonly string[] = []): SnapshotGraph {
  const components = Object.entries(holders).map(([key, written], id) => ({
    component: {
      id,
      key: key as ComponentKey,
      parentId: null,
      version: { name: key.slice(key.indexOf(':') + 1), path: `${key}.xml`, attrs: written.attrs ?? {} },
    } satisfies GraphComponent,
    written,
  }));
  const reference = (from: string, to: string, kind: string, attrs: Record<string, JsonValue>) =>
    ({ from, to, kind, attrs }) as unknown as GraphReference;
  return {
    ofType: (type: string) =>
      components.filter(({ component }) => component.key.startsWith(`${type}:`)).map(({ component }) => component),
    referencesFrom: (id: number) => {
      const found = components[id];
      if (found === undefined) return [];
      const { component, written } = found;
      return [
        ...Object.entries(written.grants ?? {}).flatMap(([to, access]) =>
          Array.from({ length: twice.includes(to) ? 2 : 1 }, (_, at) =>
            reference(
              component.key,
              to,
              'grants',
              access === null ? {} : { access: twice.includes(to) ? access.slice(at) : [...access] },
            ),
          ),
        ),
        ...(written.holds ?? []).map((to) => reference(component.key, to, 'references', { via: 'group' })),
      ];
    },
    find: (key: ComponentKey) => components.find(({ component }) => component.key === key)?.component,
  } as unknown as SnapshotGraph;
}

/** A side of a repository that defines these components and reads everything. */
const repository = (...defined: string[]): AccessSide => ({
  fromOrg: false,
  defines: (key) => defined.includes(key),
  mayLack: () => false,
});

describe('the access two snapshots give', () => {
  const FIELD = 'CustomField:invoice__c.amount__c';
  const OBJECT = 'CustomObject:invoice__c';
  const CLASS = 'ApexClass:invoicecontroller';

  it('lists what each holder gains and loses, by component, with the one access of a class as null', () => {
    const changes = accessChanges(
      {
        first: graphOf({
          'Profile:clerk': { grants: { [FIELD]: ['read'], [OBJECT]: ['read', 'edit'], [CLASS]: null } },
          'PermissionSet:viewer': { grants: { [FIELD]: ['read'] }, attrs: { userPermissions: ['ViewSetup'] } },
        }),
        second: graphOf({
          'Profile:clerk': { grants: { [FIELD]: ['read', 'edit'], [OBJECT]: ['create', 'read'] } },
          'PermissionSet:viewer': {
            grants: { [FIELD]: ['read'], [CLASS]: null },
            attrs: { userPermissions: ['ViewAllData'] },
          },
        }),
      },
      { first: repository(FIELD, OBJECT, CLASS), second: repository(FIELD, OBJECT, CLASS) },
    );
    expect(changes).toEqual({
      holders: [
        {
          key: 'Profile:clerk',
          type: 'Profile',
          name: 'clerk',
          change: 'changed',
          grants: [
            { key: CLASS, type: 'ApexClass', change: 'removed', gained: [], lost: null, component: null },
            { key: FIELD, type: 'CustomField', change: 'changed', gained: ['edit'], lost: [], component: null },
            {
              key: OBJECT,
              type: 'CustomObject',
              change: 'changed',
              gained: ['create'],
              lost: ['edit'],
              component: null,
            },
          ],
          userPermissions: { gained: [], lost: [] },
        },
        {
          key: 'PermissionSet:viewer',
          type: 'PermissionSet',
          name: 'viewer',
          change: 'changed',
          grants: [{ key: CLASS, type: 'ApexClass', change: 'added', gained: null, lost: [], component: null }],
          userPermissions: { gained: ['ViewAllData'], lost: ['ViewSetup'] },
        },
      ],
      groups: [],
      outside: 0,
      notRead: 0,
    });
  });

  it('adds up two entries of one component, and lists no holder whose access is the same', () => {
    const changes = accessChanges(
      {
        first: graphOf({ 'Profile:clerk': { grants: { [OBJECT]: ['read', 'edit'] } } }),
        second: graphOf({ 'Profile:clerk': { grants: { [OBJECT]: ['read', 'edit'] } } }, [OBJECT]),
      },
      { first: repository(OBJECT), second: repository(OBJECT) },
    );
    expect(changes.holders).toEqual([]);
  });

  it('takes a grant only an org holds of a component the other side does not define as no difference', () => {
    const org: AccessSide = { fromOrg: true, defines: () => true, mayLack: () => false };
    const first = graphOf({ 'Profile:clerk': { grants: { [FIELD]: ['read'], 'CustomObject:account': ['read'] } } });
    const second = graphOf({ 'Profile:clerk': { grants: { [FIELD]: ['read', 'edit'] } } });
    // The org is the first side: its grant of an object the repository does not define is no loss.
    expect(accessChanges({ first, second }, { first: org, second: repository(FIELD) })).toMatchObject({
      holders: [{ key: 'Profile:clerk', grants: [{ key: FIELD, change: 'changed', gained: ['edit'] }] }],
      outside: 1,
    });
    // A repository writes a grant because it means it: one only it holds is a difference, also of a component the org
    // does not define.
    const orgWithout: AccessSide = { ...org, defines: (key) => key !== 'CustomObject:account' };
    expect(accessChanges({ first, second }, { first: repository(FIELD), second: orgWithout })).toMatchObject({
      holders: [
        {
          grants: [
            { key: FIELD, change: 'changed', gained: ['edit'], lost: [] },
            { key: 'CustomObject:account', change: 'removed', lost: ['read'], component: null },
          ],
        },
      ],
      outside: 0,
    });
  });

  it('takes what a side may lack only because it did not read it as no difference', () => {
    const lacking: AccessSide = {
      fromOrg: true,
      defines: () => true,
      mayLack: (key) => key === FIELD || key === 'PermissionSet:viewer' || key === 'PermissionSetGroup:team',
    };
    const changes = accessChanges(
      {
        first: graphOf({ 'Profile:clerk': { grants: { [OBJECT]: ['read'] } } }),
        second: graphOf({
          'Profile:clerk': { grants: { [OBJECT]: ['read'], [FIELD]: ['read'] } },
          'PermissionSet:viewer': { grants: { [OBJECT]: ['read'] } },
          'PermissionSetGroup:team': { holds: ['PermissionSet:viewer'] },
        }),
      },
      { first: lacking, second: repository(OBJECT, FIELD) },
    );
    expect(changes).toEqual({ holders: [], groups: [], outside: 0, notRead: 3 });
  });

  it('lists a holder and a group that one side holds alone, with all they grant and hold', () => {
    const changes = accessChanges(
      {
        first: graphOf({
          'PermissionSet:viewer': { grants: { [OBJECT]: ['read'] } },
          'MutingPermissionSet:no_edit': {
            grants: { [OBJECT]: ['edit'] },
            attrs: { mutedUserPermissions: ['ViewSetup'] },
          },
          'PermissionSetGroup:team': { holds: ['PermissionSet:viewer', 'MutingPermissionSet:no_edit'] },
        }),
        second: graphOf({
          'PermissionSet:viewer': { grants: { [OBJECT]: ['read'] } },
          'PermissionSetGroup:team': { holds: ['PermissionSet:viewer'] },
          'PermissionSetGroup:others': { holds: ['PermissionSet:viewer'] },
        }),
      },
      { first: repository(OBJECT), second: repository(OBJECT) },
    );
    expect(changes).toEqual({
      holders: [
        {
          key: 'MutingPermissionSet:no_edit',
          type: 'MutingPermissionSet',
          name: 'no_edit',
          change: 'removed',
          grants: [
            { key: OBJECT, type: 'CustomObject', change: 'removed', gained: [], lost: ['edit'], component: null },
          ],
          userPermissions: { gained: [], lost: ['ViewSetup'] },
        },
      ],
      groups: [
        {
          key: 'PermissionSetGroup:others',
          name: 'others',
          change: 'added',
          gained: [{ key: 'PermissionSet:viewer', name: 'viewer' }],
          lost: [],
        },
        {
          key: 'PermissionSetGroup:team',
          name: 'team',
          change: 'changed',
          gained: [],
          lost: [{ key: 'MutingPermissionSet:no_edit', name: 'no_edit' }],
        },
      ],
      outside: 0,
      notRead: 0,
    });
  });
});
