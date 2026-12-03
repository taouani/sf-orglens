import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { compileCacheFolder } from '../src/compile-cache.ts';
import { tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

describe('the folder of the compile cache', () => {
  it('is below the cache folder of the user on Linux, $XDG_CACHE_HOME where it is an absolute path', () => {
    expect(compileCacheFolder({}, 'linux', '/home/ada')).toBe('/home/ada/.cache/sf-orglens/compile-cache');
    expect(compileCacheFolder({ XDG_CACHE_HOME: '/var/cache/ada' }, 'linux', '/home/ada')).toBe(
      '/var/cache/ada/sf-orglens/compile-cache',
    );
    expect(compileCacheFolder({ XDG_CACHE_HOME: 'cache' }, 'linux', '/home/ada')).toBe(
      '/home/ada/.cache/sf-orglens/compile-cache',
    );
    expect(compileCacheFolder({ XDG_CACHE_HOME: '' }, 'freebsd', '/home/ada')).toBe(
      '/home/ada/.cache/sf-orglens/compile-cache',
    );
  });

  it('is in ~/Library/Caches on macOS', () => {
    expect(compileCacheFolder({ XDG_CACHE_HOME: '/elsewhere' }, 'darwin', '/Users/ada')).toBe(
      '/Users/ada/Library/Caches/sf-orglens/compile-cache',
    );
  });

  it('is in %LOCALAPPDATA% on Windows, or in AppData\\Local of the home folder', () => {
    expect(compileCacheFolder({ LOCALAPPDATA: 'D:\\Local' }, 'win32', 'C:\\Users\\ada')).toBe(
      'D:\\Local\\sf-orglens\\compile-cache',
    );
    expect(compileCacheFolder({}, 'win32', 'C:\\Users\\ada')).toBe(
      'C:\\Users\\ada\\AppData\\Local\\sf-orglens\\compile-cache',
    );
  });

  it('is none where no absolute folder is known, so that nothing is written where a command runs', () => {
    expect(compileCacheFolder({}, 'linux', '')).toBeUndefined();
    expect(compileCacheFolder({ XDG_CACHE_HOME: 'cache' }, 'linux', 'home')).toBeUndefined();
    expect(compileCacheFolder({ LOCALAPPDATA: 'Local' }, 'win32', '')).toBeUndefined();
  });
});

describe('the binary', () => {
  it('keeps its compiled code in the folder of the user, and nowhere in the folder it runs in', () => {
    const home = realpathSync(dirs.next());
    const cwd = realpathSync(dirs.next());
    const env: Record<string, string | undefined> = { ...process.env, HOME: home, USERPROFILE: home };
    // The setup of the tests points every process at a cache of its own. This test asks for the folder of the user.
    delete env['NODE_COMPILE_CACHE'];
    delete env['NODE_DISABLE_COMPILE_CACHE'];
    delete env['XDG_CACHE_HOME'];
    env['LOCALAPPDATA'] = join(home, 'AppData', 'Local');
    const bin = fileURLToPath(new URL('../src/bin.ts', import.meta.url));
    const result = spawnSync(process.execPath, ['--conditions=@sf-orglens/source', bin, '--version'], {
      cwd,
      env,
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const folder = compileCacheFolder(env, process.platform, home);
    expect(folder).toBeDefined();
    expect(existsSync(folder ?? '')).toBe(true);
    expect(readdirSync(folder ?? '').length).toBeGreaterThan(0);
    expect(readdirSync(cwd)).toEqual([]);
  });
});
