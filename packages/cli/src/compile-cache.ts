/**
 * The compile cache of Node.js for the command line (decision record 0134).
 *
 * Node.js can keep the code it compiles of each module in a folder, and read it from there at the next start instead
 * of compiling the module again, which took up to a quarter off the start of a command on a machine of the author.
 * OrgLens gives it a folder of the user's own, below the folder where the system keeps the caches of the user, and not
 * the temporary folder of the system that Node.js takes by default: on Linux every user of the machine can write there,
 * and one of them could put code into it that the OrgLens of another would run. The first start after an install or an
 * update writes the cache and is slower. `NODE_COMPILE_CACHE` names another folder and `NODE_DISABLE_COMPILE_CACHE=1` turns the cache off:
 * Node.js reads both before this code runs, and they win over it.
 */
import { enableCompileCache as enableInNode } from 'node:module';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

/**
 * The folder of the cache: `sf-orglens/compile-cache` in the folder of the caches of the user, which is
 * `%LOCALAPPDATA%` on Windows, `~/Library/Caches` on macOS and `$XDG_CACHE_HOME` or `~/.cache` elsewhere. Undefined
 * where neither the variable nor the home folder is an absolute path, so that no cache is written into the folder a
 * command runs in.
 */
export function compileCacheFolder(
  env: Readonly<Record<string, string | undefined>>,
  platform: string,
  home: string,
): string | undefined {
  const path = platform === 'win32' ? win32 : posix;
  const absolute = (value: string | undefined): string | undefined =>
    value !== undefined && value !== '' && path.isAbsolute(value) ? value : undefined;
  const fromHome = (...segments: string[]): string | undefined => {
    const base = absolute(home);
    return base === undefined ? undefined : path.join(base, ...segments);
  };
  const caches =
    platform === 'win32'
      ? (absolute(env['LOCALAPPDATA']) ?? fromHome('AppData', 'Local'))
      : platform === 'darwin'
        ? fromHome('Library', 'Caches')
        : (absolute(env['XDG_CACHE_HOME']) ?? fromHome('.cache'));
  return caches === undefined ? undefined : path.join(caches, 'sf-orglens', 'compile-cache');
}

/** Turns the cache on in that folder. Where that cannot be done, the command starts without it, and says nothing. */
export function enableCompileCache(): void {
  try {
    const folder = compileCacheFolder(process.env, process.platform, homedir());
    if (folder !== undefined) enableInNode(folder);
  } catch {
    // Node.js reports a folder it cannot write in the result of the call and does not throw. Anything that throws
    // here, such as a home folder the system does not know, leaves the command without the cache.
  }
}
