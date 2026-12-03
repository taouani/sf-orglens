# The change sets of two public codebases

What `orglens impact --base <parent> --head <commit>` (decision records
[0120](../../adr/0120-what-refers-to-the-changes-between-two-commits.md) and
[0123](../../adr/0123-the-verdicts-of-the-changes-between-two-commits.md)) gives for the last 20 commits of two public
codebases of `fixtures/corpora.toml`, held against the files Git names as added, deleted or modified in each commit.
This is the second half of the history of work package 9 of the [Phase 4 plan](../../plans/phase-4.md): the proof "a
change set names what it changes, on changes I did not write". It has no pass mark of its own. Pass mark 3, the history
of the fixture project, is held by `compare-history.test.ts`, which runs in CI.

A claim marked `[history]` is from one run of `pnpm run corpora:history` on 3 December 2026, on a virtual machine with
Linux and Node.js v24.22.3. A claim marked `[by hand]` was read in the files of the codebases at their commits, or in
the JSON of the answers of a commit, which the script does not print. `[unverified]` marks what I did not check, and
`[my reading]` a conclusion of mine from what was checked.

## How it was taken

`fixtures/corpora.toml` gives apex-recipes and nebula-logger a `depth` of 21: `pnpm run corpora:fetch` fetches each
with the commit it is pinned at and the 20 commits before it, along the first parents. Neither history holds a merge
among those commits `[by hand]`. The commits of apex-recipes are from 29 September to 1 November 2026, those of
nebula-logger from 23 February to 25 August 2026 `[by hand]`.

`packages/engine/test/corpora/history.ts` gives each codebase a new workspace with a Git source of its package folders,
as `fixtures/corpora.toml` names them (`force-app`, and `nebula-logger/core`). For each of the 20 commits, the pinned
one last, it asks the engine what `orglens impact --base <parent> --head <commit>` asks (`impactOfChanges` of the
workspace): a snapshot at each of the two commits, their analyses, their comparison, and the answers about each change.
It then compares the same two snapshots again (`compare` of the workspace) and puts each file that
`git diff --name-status -z --no-renames <parent> <commit>` names in the package folders in one group:

- **listed**: a component of the comparison that is changed lists the file, or a component that is added or removed is
  made of it on the side that defines it;
- **explained**: a component that is the same lists the file, with differences that the table of defaults explains;
- **same meaning**: both snapshots hold the file, no component lists it, and the component it is a file of was compared
  on both sides, because the two mean the same;
- **ignored**: neither snapshot holds the file, and the `.forceignore` of the codebase leaves it out at the commit that
  has it, as a Git source applies it;
- **moved**: one snapshot holds the file, the component it is a file of is defined and compared on both sides, and no
  component lists it, because the component means the same in another folder;
- **unlisted**: any other file, which is a change the comparison misses, also one that neither snapshot holds because
  the Salesforce library makes no component of it.

A file that a component lists and Git does not name is **extra**, which is a change the comparison makes up. The
script prints the groups by commit, with the counts of the answers, and paths and keys of the codebases, but no text
of them.

## What it found

| | apex-recipes | nebula-logger |
| --- | --- | --- |
| Commits that change a file of the package folders | 4 of 20 | 17 of 20 |
| Files Git names | 404 (403 modified, 1 deleted) | 559 (499 modified, 47 added, 13 deleted) |
| listed | 400 | 501 |
| explained | 0 | 3 |
| same meaning | 0 | 0 |
| ignored | 4 | 47 |
| moved | 0 | 8 |
| unlisted | 0 | 0 |
| extra | 0 | 0 |
| Components added, removed, changed | 0, 0, 264 | 21, 0, 420 |
| Members and elements changed (`parts`) | 342 | 316 |
| Components asked about | 603 | 713 |
| Results of the answers | 970 | 22,917 |
| Verdicts | none | 40 `refused`, 5,499 `reached` |
| Comparisons complete | 20 of 20 | 20 of 20 |
| Change sets whose answers are all complete | 16 of 20 | 3 of 20 |
| Change sets that may miss something (`mayMiss`) | 0 | 0 |
| Seconds for one commit | 0.9 to 1.7, 21.4 in all | 3.6 to 5.0, 83.2 in all |

All numbers are `[history]`.

**Every file Git names is accounted for, and nothing is made up.** No file is unlisted and none is extra, in 40
commits `[history]`. The groups other than `listed` are each what the rules say:

- The 51 ignored files are left out by the `.forceignore` of their codebase `[history]`, by these rules `[by hand]`: 47
  test files of Jest and their data below `__tests__` (3 in apex-recipes, 44 in nebula-logger), one `.eslintrc.json` of
  apex-recipes, and three files of a static resource of nebula-logger that its `.forceignore` names one by one.
- The 3 explained files are fields of `LogEntryTag__c` in the release commit `a5cac078e574` of nebula-logger, to each
  of which the commit adds `<trackHistory>false</trackHistory>` and nothing else `[by hand]`. The table of defaults
  explains that element, so the fields are the same but for defaults, and the change set leaves them out.
- The 8 moved files are 4 components of commit `8d50108fd56a` of nebula-logger, 3 custom permissions and a remote site
  setting, whose files the commit moves from one folder of the package folder to another without a change `[by hand]`.
  An org holds no folder, so each component is the same on both sides.

No component is changed with no file that differs (`changedWithoutFiles`), and no comparison has a component it
cannot place (`notCompared`) or one it may lack only because it did not read it (`notRead`) `[history]`.

**No change set with a change is complete.** A change set is complete only where every answer in it is. The 4 change
sets of apex-recipes and the 17 of nebula-logger that change a file of the package folders are not, and the others
change nothing `[history]`. Of the one read, the change of a static resource in commit `a8042b944509` of apex-recipes,
the answer names in `notCovered` the types the snapshot holds that the analysis does not read, or reads in part, and
that can name a static resource, such as page layouts, a Lightning page and Lightning web components `[by hand]`. None
of the 40 change sets may miss something (`mayMiss`): nothing of a type the analysis reads was left unread, and no
analysis had an error `[history]`.

## The 40 verdicts `refused`

Between two commits, a removed component is judged on its delete (record 0123). In these commits no whole component is
removed, but members of classes are: in 6 commits of nebula-logger, 17 members. 12 of them, in 5 commits, have results,
so their answers have verdicts, and no other answer has one `[by hand]`. The member of the sixth commit, `57ffd2cfbf11`,
is a test method, which nothing refers to. Every one of the 40 `refused` is a result at depth 1, a class, a member or a
Lightning web component that names the removed member in the first commit `[by hand]`. The commits are of the main line
of the codebase, which as far as I know compiles at each of them `[unverified]`, so what names the removed member in the
first commit names in the second a member that commit defines, or nothing, and Salesforce takes the commit: each of the
40 verdicts is wrong for the change set `[my reading]`. They are of three kinds:

- **A member the commit removes and whose users it changes**, 32 results in commits `55ba832d1d51` and `f649b84e644c`: a
  method and a property of `Logger`, and three methods of `LogEntryEventBuilder` and its inner class, whose users the
  same commits change, themselves or in a member they hold `[by hand]`. Record 0123 takes a result that the second
  commit changes to name the removed component still, unless it is a field or an object, since a call of a method the
  snapshot does not hold leaves no reference that would show it.
- **A method whose parameters the commit changes**, 5 results in commits `91518a07ad51` and `dba69dc5ad6d`: the key of
  `RelatedLogEntriesController.getQueryResult` holds its parameters, so the comparison has the method removed and one
  of the same name added. The test class and the Lightning web component that call it call the new one in the second
  commit, the component by the same import `[by hand]`.
- **A member variable the commit turns into a property of the same name**, 3 results in commit `325a258ca4bf`:
  `LoggerStackTrace.IGNORED_APEX_ORIGINS`, the class and two methods of it that read the name. The commit does not
  change the two methods: they read the property in the second commit `[by hand]`.

Each of the three is a limit that record 0123 states under "What is not done": only of a removed field or object is a
result that the second commit changes found to name it no more, and a component renamed in the second commit is judged
under its old name. Here it shows on code I did not write, and for members of a class, which the history of the fixture
does not hold: it removes whole components, and no member of a class alone `[by hand]`. Of the 5,499 results `reached`,
25 are results the second commit removes as well, 30 are found through one it removes, 23 through one that is `refused`,
and 5,421 through one whose verdict the rules give as "what it refers to still works" `[by hand]`. A verdict `refused`
is the strongest there is, so a change set with one is shown at its worst, and `--fail-on refused` would have ended 5 of
the 17 commits of nebula-logger with `3`. Reading the second commit for a call of a removed member, by its name, would
take most of the 40 `[unverified]`; this is for the work of the correctness gate.

## Limits

Two codebases and 40 commits, 21 of them with a change, written by others but for repositories, not for an org. The
history is along the first parents only, and holds no merge. The answers were not read one by one: the 40 `refused`
were, and of the 5,499 `reached` none. The comparison is held against the paths Git names, which says whether a file
changed, not whether a component means something else: a change of a file that the comparison calls the same, as the
3 explained files, is taken as the table says, without a second opinion. The times are of the engine in the process of
the script, from its source, without the start of the command line.
