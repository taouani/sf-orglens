/**
 * What `snapshot` says on the standard error stream when a snapshot of an org retrieves its profiles, permission sets
 * and groups again with what they can give access to (decision record 0126), its translations with what they
 * translate (decision record 0161), and the settings of its profiles with the profiles (decision record 0178).
 *
 * The mock org of the tests of the command line holds Apex classes only, so a snapshot of it makes no such retrieve.
 * So the engine is wrapped here: it tells the step a test sets before it takes a snapshot of a repository. The tests
 * of the engine show when a snapshot of an org tells it (`org-snapshot.test.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Engine from '@sf-orglens/engine';
import { orglens, tempDirs } from './helpers/run.ts';

const engineState = vi.hoisted(() => ({
  /** The steps `access` that a snapshot tells, as `[components, translations, granted, settings]`. */
  access: [] as (readonly [number, number, number, number])[],
}));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  return {
    ...engine,
    openWorkspace: async (locator?: Engine.WorkspaceLocator): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator);
      return {
        ...workspace,
        snapshot: async (source, options) => {
          for (const [components, translations, granted, settings] of engineState.access) {
            options?.onProgress?.({ step: 'access', snapshot: 1, components, translations, granted, settings });
          }
          return workspace.snapshot(source, options);
        },
      };
    },
  };
});

const dirs = tempDirs();
afterEach(() => {
  engineState.access = [];
  dirs.cleanUp();
});

const FILES: Readonly<Record<string, string>> = {
  'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n',
  'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }] }\n',
  'force-app/main/default/classes/Parcel.cls': 'public class Parcel {}\n',
  'force-app/main/default/classes/Parcel.cls-meta.xml':
    '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>66.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
};

function project(): string {
  const dir = dirs.next();
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, ...path.split('/')), content);
  }
  return dir;
}

describe('the retrieve of the access components, as the command line tells it', () => {
  it('says on the standard error stream how many are retrieved again, and with how many components', async () => {
    engineState.access = [
      [5, 0, 52, 0],
      [1, 0, 1, 0],
      [5, 3, 70, 0],
      [0, 1, 9, 0],
      [5, 3, 70, 2],
      [5, 0, 52, 2],
      [0, 1, 9, 1],
      [0, 0, 0, 2],
      [0, 0, 0, 1],
    ];
    const run = await orglens(project(), ['snapshot', 'work']);
    expect(run.code).toBe(0);
    expect(run.stderr.split('\n').filter((line) => line.includes('again'))).toEqual([
      'Snapshot #1: every chunk is stored. Retrieving 5 profiles, permission sets and groups again, with 52 components they can give access to.',
      'Snapshot #1: every chunk is stored. Retrieving 1 profile, permission set or group again, with 1 component it can give access to.',
      'Snapshot #1: every chunk is stored. Retrieving 5 profiles, permission sets and groups and 3 translations again, with 70 components they can give access to or translate.',
      'Snapshot #1: every chunk is stored. Retrieving 1 translation again, with 9 components it translates.',
      'Snapshot #1: every chunk is stored. Retrieving 5 profiles, permission sets and groups and 3 translations again, with 70 components they can give access to or translate, and 2 settings of profiles with the profiles.',
      'Snapshot #1: every chunk is stored. Retrieving 5 profiles, permission sets and groups again, with 52 components they can give access to, and 2 settings of profiles with the profiles.',
      'Snapshot #1: every chunk is stored. Retrieving 1 translation again, with 9 components it translates, and 1 setting of a profile with the profiles.',
      // A refresh that took the four types over and finds no translation (decision record 0177).
      'Snapshot #1: every chunk is stored. Retrieving 2 settings of profiles again, with the profiles.',
      'Snapshot #1: every chunk is stored. Retrieving 1 setting of a profile again, with the profiles.',
    ]);
  });
});
