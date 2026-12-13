# Benchmark of the workspace database

This folder holds the benchmark that the storage decisions rest on
([0006](../docs/adr/0006-sqlite-single-store.md), [0007](../docs/adr/0007-immutable-snapshots.md),
[0026](../docs/adr/0026-workspace-database.md)). It is kept so that the numbers can be measured again whenever the
schema changes, and on other machines.

```sh
pnpm run bench                      # default driver, shared-version layout, 2 snapshots
pnpm run bench node cas 10          # 10 snapshots
pnpm run bench node int 10          # the same data as full copies per snapshot
pnpm run bench bs3 cas 2            # with the fallback driver
pnpm run bench node cas 2 --out result.json
```

It needs no org and no network. It builds its database in a temporary folder, prints its measurements as JSON and
removes the folder, also when it fails. An interrupted run leaves its folder, and the next run removes such
folders once they are an hour old. A run with 2 snapshots takes about 15 seconds. With 10
snapshots the shared-version layout takes about 20 seconds and the full-copy layout about a minute and a half.

`pnpm run bench:store` is the second benchmark. It writes the same org through the store of the engine and reads
it through the interface of the engines (decision record
[0040](../docs/adr/0040-components-and-references-in-the-database.md)):

```sh
pnpm run bench:store                # default driver, the org of Phase 0, 2 snapshots
pnpm run bench:store node 1 10      # 10 snapshots
pnpm run bench:store node 2 10      # an org of twice the size
pnpm run bench:store bs3 1 2        # with the fallback driver
pnpm run bench:store node 1 2 --out result.json
```

A run with 2 snapshots takes about 35 seconds, and one with 10 snapshots of the org of twice the size about two
and a half minutes.

`pnpm run bench:corpora` is the third. It times the commands of OrgLens on the public codebases of
`fixtures/corpora.toml`, as a person runs them: the built command line, a new process for every command.

```sh
pnpm run build && pnpm run corpora:fetch       # it needs both
pnpm run bench:corpora                         # every codebase that was downloaded, 5 runs each
pnpm run bench:corpora pmm --runs 3            # the named ones
pnpm run bench:corpora npsp --copies 98        # also a made-up source: NPSP with every object copied 98 times
pnpm run bench:corpora coral-cloud --copies 580 # Coral Cloud with every object and every flow copied 580 times
pnpm run bench:corpora npsp --apex-copies 4    # NPSP with every class and trigger copied 4 times
pnpm run bench:corpora npsp --copies 98 --out result.json
```

Without `--copies` it takes ten minutes or more for NPSP, most of them to ask about every field and every class of
NPSP and find those that most components refer to. With `--copies 98` it takes a few minutes more, and half a
gigabyte in the temporary folder while it runs. With `--apex-copies 4` every run of the made-up source takes about two
minutes. An interrupted run leaves its folders, and the next run removes such folders once they are an hour old.

`pnpm run bench:compare` is the fourth. It times `orglens compare` on two synthetic orgs (pass mark 6 of the
[plan of Phase 4](../docs/plans/phase-4.md), decision record [0037](../docs/adr/0037-performance-targets.md)):

```sh
pnpm run build                      # it needs the built command line
pnpm run bench:compare              # two orgs of factor 2, each comparison run 3 times
pnpm run bench:compare 1 --runs 5   # two orgs of the size of Phase 0, 5 runs
pnpm run bench:compare 2 --targets  # also the impact question and the analysis of the first org
pnpm run bench:compare 2 --out result.json
```

A run of factor 2 takes about six minutes, and at most about 420 MiB in the temporary folder while it runs. With
`--targets` it takes about two minutes more, the time of the commands it adds. An interrupted run leaves its folder,
and the next run removes such folders once they are an hour old. `--runs` sets how often each comparison is run, by the
engine and as each command, and each impact question as each command.

## What it measures

`generate.mjs` builds a synthetic org from a fixed seed: about 10,000 top-level components (objects, classes,
triggers, flows, layouts and others), about 147,000 components once fields, methods and flow elements are counted,
and about 600,000 references. Popular fields and methods get many more references than others, as in a real org.
Between snapshots, 2 percent of the top-level components change, 0.3 percent are removed and 0.3 percent are added.

`bench.mjs` loads the snapshots in one of three layouts and measures:

- load time and database size per snapshot, and the size of each table;
- impact queries in SQL (a recursive query, five levels deep and unbounded) from a hub field and from an ordinary
  field;
- the same traversals on an adjacency list held in memory, with the time to load it;
- lookup by name with full-text search, compared with `LIKE`;
- the diff of two snapshots, and the time to delete the oldest snapshot.

The layouts are `cas` (an identity row per component, a version row per distinct content, a membership row per
snapshot), `int` (a full copy of every row per snapshot, with integer ids) and `text` (a full copy with text keys).

`store.mjs` writes every snapshot with `writeAnalysis` and measures:

- the time to write a snapshot and the size of the database after each, the size of each table, and the time to
  write the analysis of the last snapshot again;
- the time to find a component, to read the references to a hub field and to an ordinary field, and to walk five
  steps from each, one question at a time through `sqlGraph`;
- the impact question as a command asks it, with `impactOf` on a database that was just opened: from an
  ordinary field and from the hub field, to a depth of five and without a limit, and from the hub field over
  confirmed references only. For each case it gives the time of the first call, the median of the next three,
  the number of results, the size of the answer as JSON, and the time to answer once more and turn the answer
  into text. The ordinary field is the one in the middle of all fields that something refers to, by how many
  do.

The time to make the components in memory is given apart, because an analyser makes them and not the store.

`corpora.mjs` gives every run of a codebase a new workspace with one source, the package folders of the
codebase read from the disk, and measures the whole time of each command, with the start of Node.js and the
printing:

- `snapshot`, which reads the files, stores them and analyses them, and `analyse`, which analyses them again;
- `coverage`;
- `impact` from the field most components refer to, as text and as JSON, and from the first field that exactly
  one component refers to. It finds the two by asking `impact` for every field, up to 1,000.
- `impact` from the class most components refer to, as JSON. It finds it by asking `impact` for every class, and
  also gives the least, the median, the ninetieth percentile and the most of the lengths of those answers. A name
  that fits two components is not asked.

It prints the least and the most of the runs, the count of files, components and references, whether the analysis
is complete and how many files of Apex it could not read, and the size of the database. For each command it also
prints the most memory its process held in any run, the peak of its resident set in MiB, which holds Node.js itself
and SQLite besides the heap of JavaScript. A module loaded before the command (`--import`) reads it when the
process ends. With `--copies n` it also builds a source that is not real: the first named codebase, or the first of
the manifest when none is named, with every folder of an object and every flow in the source format
(`.flow-meta.xml`) copied `n` times under another name. A copy of a flow names the copies of the objects of the
codebase where it names them as its objects (`object`, `objectType`), so that its records are those of the copy,
and keeps every other name. The copy is a Git repository with one commit, with the project file and the
`.forceignore` of the codebase, so that it is read the way the codebase is. It stands for a repository with very
many objects, fields and flows, and it is asked the same two questions as the codebase it is made of. It is no
org: its files are small, most of its components are of the few types the analysis reads, and the copy of a
standard object keeps formulas and flows that name fields the copy cannot have. Only fields in files of their own
are asked about, so a codebase in the metadata format, such as V4S, gets no impact question about a field.

With `--apex-copies n` it builds a second source that is not real: the same codebase with every class and trigger
copied `n` times into a package folder of its own (`copies`), as `Name_1.cls` to `Name_n.cls`. In each copy every
word that is the name of a class or a trigger of the codebase gets the same ending, in any case, so that a copy
calls, extends and uses the classes of its own copy. Objects and fields keep their names, so every copy reads and
writes the fields of the codebase. It stands for a repository with very much Apex, and it is asked the questions
of the codebase it is made of.

`compare.mjs` writes the files of the synthetic org, which the other two do not: for each top-level component the files
a repository in the source format holds of its type, as text a person would recognise, with every field, method and
element of the generator in them. A report and an email template lie in a folder, and a record of custom metadata needs
its type, so the script writes a folder of reports, a folder of templates and a type of custom metadata with one field
beside them. The labels are one file. It writes three snapshots into the database of a workspace of the built command
line, each with an analysis made as `store.mjs` makes it, by the version of the engine that compares them. Each analysis
keeps the components the files of its snapshot resolve into, as an analysis of that version does (decision record
[0151](../docs/adr/0151-an-analysis-keeps-what-it-resolved-the-files-into.md)): the script resolves them with the engine,
and prints how long that took for each snapshot (`resolve_s`).

- `a`, the first org;
- `b@2`, the second org: the first with 0.8 percent of its files changed in what they mean, a sentence of a
  description, a line of a method, a label of an element of a flow, a column of a report, and one top-level component
  in a thousand removed and as many added from the reserve of the generator, so that about one percent of the files
  differ. The analysis gives each component that a changed file holds a new version, and of a class or a flow only the
  method or the element that holds the change besides;
- `b@3`, the same second org with every file of an object and of a field holding the elements an org writes where a
  file gives nothing, which the table of defaults explains, as an org held against its repository does. Every object
  and field gets a new version. The type of custom metadata and its field get none of these elements.

For `a` against `b@2` and against `b@3` it measures the time of `compareOf` of the engine on a database that was just
opened, and the time and the most memory of `orglens compare` run as a command, with `--json` and as text, with the
start of Node.js and the printing. `compareOf` runs in the process of the script, beside the memory of the generator,
and its first run also loads the Salesforce library and finds the code of the engine not yet compiled by Node.js. It
runs from the source of the engine, and the command from its build: the script warns where a file of the source is
newer than the build. It prints the files that differ, the components the comparison counts by type, and
the size of the JSON.

With `--targets` it also measures, after the comparisons, the other targets of record
[0037](../docs/adr/0037-performance-targets.md) that it can on `a` (work package 6 of the
[plan of the correctness gate](../docs/plans/correctness-gate.md)), and counts its components as an org lists them, a
top-level component or a field (record
[0146](../docs/adr/0146-the-components-of-the-targets-are-counted-as-the-org-lists-them.md)):

- `orglens impact` run as a command, with `--json` and as text, from the field that most references of the generator
  point at and from an ordinary one, the one in the middle of the fields that something refers to, by how many do, as
  `store.mjs` chooses them, with the time, the most memory, the exit codes, the number of results and the size of the
  answer;
- `orglens analyse a`, which analyses the files of `a` with the engine in place of the analysis of the generator, with
  its time, its most memory, and the components, references and issues of the analysis. It comes last, since it
  replaces what the impact questions read.

## Limits

The org is synthetic. A real org can have many more references, above all if permission grants are stored as
references. `bench.mjs` uses its own tables, not the schema of the engine, because the tables for components and
references did not exist when it was written. It also uses the two SQLite bindings directly and not the store of the engine: it
reads rows as arrays and keeps its statements prepared. The store prepares a statement once and keeps it, but it
returns rows as objects and checks every value, so reading many rows through it is slower than the figures here.
`store.mjs` measures that. Numbers from one machine say little about another: the recorded ones are from Linux.
`corpora.mjs` measures folders on a disk and no org. The memory it gives is that of the whole process, not of the
heap alone. The files of `compare.mjs` are short and alike, few of them are read by the comparison in the case of one
percent, and the analysis is that of the generator, not of the engine: an org of the same size can hold larger files,
other types and more references. The files name few of the references of the generator, so the analysis of the engine
that `--targets` times finds few references in them: it reads files of the size of an org, not an org's references.
The numbers of `bench.mjs` are in
[docs/research/phase-0/store-benchmark.md](../docs/research/phase-0/store-benchmark.md), those of `store.mjs` in
[docs/research/phase-1/store-benchmark.md](../docs/research/phase-1/store-benchmark.md), those of `compare.mjs` in
[docs/research/phase-4/compare-benchmark.md](../docs/research/phase-4/compare-benchmark.md) and, with what the
analysis keeps, in [docs/research/gate/compare-benchmark.md](../docs/research/gate/compare-benchmark.md), and those of
`corpora.mjs` in [docs/research/phase-1/public-codebases.md](../docs/research/phase-1/public-codebases.md),
[docs/research/phase-2/public-codebases.md](../docs/research/phase-2/public-codebases.md) and
[docs/research/phase-3/public-codebases.md](../docs/research/phase-3/public-codebases.md). The numbers of the targets
of record 0037, which `--targets` takes, are in [docs/benchmarks.md](../docs/benchmarks.md), with the impact times of
`store.mjs` and the times of the test org.
