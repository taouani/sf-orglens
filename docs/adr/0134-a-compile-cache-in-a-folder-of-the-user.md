# 0134. A compile cache in a folder of the user

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (made during the build, with the choices the author made in it, which the maintainer can strike,
  and the answer of the maintainer of 2026-12-03 on how the budget is measured)

## Context

The [Phase 0 plan](../plans/phase-0.md) holds a budget for a command that needs no org: under 150 ms on CI Linux,
measured by `pnpm run check:startup` as the median of repeated runs of `orglens status` in a new process. The check
failed on `main` in the job "Check (ubuntu-latest, Node 24)" of runs 518 and 523 of CI, with 155 ms. The code did not
get slower in one step: the commands of Phase 4 made the program a little larger with each pull request, and the
runners of GitHub differ. Where an empty Node.js program took 24 to 27 ms, `orglens status` took 142 to 155 ms in
this phase, and where it took 17 to 21 ms, 85 to 113 ms. `orglens --version`, which opens no database, took 146 ms in
the same job: most of a start is Node.js compiling the modules the command loads.

Node.js can keep the code it compiles of each module in a folder, and read it from there at the next start instead of
compiling the module again (`module.enableCompileCache`). It checks each entry against the source of its module and
compiles the module again where they differ. On a machine of the author (Linux x64, Node.js v24.22.3), `orglens status`
took 94 to 116 ms with the cache and 120 to 126 ms without it, at the median of three runs of `pnpm run check:startup`.
The first start, which writes the cache into an empty folder, took 137 to 172 ms: more than a start without the cache.
The cache held 9.0 MB after them.

Without a folder, Node.js takes one in the temporary folder of the system (`node-compile-cache`). On Linux every user of
the machine can write in that folder, and one of them can create the folder of the cache before another user does, and
put code into it that the OrgLens of the other would load. The review of the pull request of this record showed that
Node.js 24.22.3 does not check who owns the folder or an entry: it accepted an entry of a folder of another user that
anyone could write. `tsc` and `eslint` turn the cache on in that folder; they are tools of the repository and are not
shipped.

## Decision

1. **The binary turns the compile cache on in a folder of the user** (`packages/cli/src/compile-cache.ts`):
   `sf-orglens/compile-cache` in the folder of the caches of the user, which is `%LOCALAPPDATA%` on Windows, or
   `AppData\Local` in the home folder where the variable is not set, `~/Library/Caches` on macOS and
   `$XDG_CACHE_HOME`, or `~/.cache` where it is not set, elsewhere (`compileCacheFolder`). A variable that is not an
   absolute path counts as not set, and where no absolute folder is known, the cache stays off, so that nothing is
   written into the folder a command runs in. `bin.ts` turns it on after its check of the version of Node.js and before
   it loads the rest, so that the code of the rest is kept in it.
2. **The variables of Node.js win.** `NODE_COMPILE_CACHE` names another folder and `NODE_DISABLE_COMPILE_CACHE=1`
   turns the cache off. Node.js reads both before the binary runs. A folder that cannot be written leaves the command
   without the cache, and nothing is printed.
3. **The cache holds code that Node.js compiled from OrgLens and its libraries**, and nothing of a source, a snapshot
   or a workspace. Node.js keeps a folder in it for each version of Node.js. OrgLens never removes anything of it.
4. **The budget, as the maintainer answered on 2026-12-03:** `pnpm run check:startup` holds the median of
   `orglens status` with the cache, after runs that fill it, to 150 ms (`ORGLENS_STARTUP_BUDGET_MS`), and without the
   cache (`NODE_DISABLE_COMPILE_CACHE=1`) to 200 ms (`ORGLENS_STARTUP_UNCACHED_BUDGET_MS`), both enforced on Linux. The
   first start, each run in an empty folder of its own, is printed and held against neither.
5. **Tests write no cache outside their home.** Each test process points `NODE_COMPILE_CACHE` at a folder in its own
   home folder (`tools/vitest-setup.js`), which the processes it starts take over. One test starts the binary without
   the variable and with a home folder of its own, and finds the cache in the folder of the user and nothing in the
   folder it ran in. Another puts a file where the folder of the caches would be, and the binary starts without the
   cache and prints nothing.
6. **A command loads the largest parts of the engine only where it uses them** (added on 2026-12-31, as a choice of the author). The engine
   loaded all of its code with every command, and the resolver of Apex alone had grown to a seventh of it, so each new rule
   of the analysis made `orglens status` slower. CI measured 150 and then 151 ms in one job on the pull request of
   decision record 0254. The analysis, the snapshot of an org and the modules of `api/` behind `impact`, `access`,
   `show`, `list` and `compare` are now loaded by the functions of the workspace that need them (`import()`). The walk of
   an impact answer, the cross-check, the reader of Apex and some of the readers of XML are still loaded with the engine,
   through constants the API exports and through the module that also reads a stored analysis. `orglens status` compiles
   half as much code as before, and took 101 and 105 ms instead of 123 and 136 ms, at the median of 20 and of
   30 runs in turn on a machine of the author. A test names the modules that are not loaded with the engine (`packages/engine/test/api-start.test.ts`).

## Consequences

- From the second start on, a command that needs no org starts faster on every system. The first start after an
  install, an update of OrgLens or a new version of Node.js writes the cache and is slower than a start without it.
- The budget of 150 ms says nothing of the first start, and of a machine where the cache cannot be written. The budget
  of 200 ms without the cache keeps the start without it from growing unseen, and the first start is printed in CI.
- The folder of the cache grows by about 9 MB with each version of Node.js, which has a folder of its own in it.
  How it grows with updates of OrgLens was not measured. A user who removes the folder loses nothing.
- The temporary folder of the system is ruled out for the cache of the binary.
- Documented in "Start-up time" of [cli.md](../cli.md#start-up-time), in the
  [configuration](../configuration.md#the-compile-cache-outside-the-workspace) and in `SECURITY.md`.
