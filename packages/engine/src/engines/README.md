# `engines` layer

The deterministic engines: impact, comparison, access and coverage.

`impact.ts` is the first of them (decision record 0044). It walks the references of one snapshot from a
component, level by level, through the interface `SnapshotGraph` of the store, and says what an answer does not
cover. It knows nothing of SQL, of sources or of the command line.

`meaning.ts` reads what a file means and says where two files differ in it, and `defaults.ts` is the table of what
Salesforce writes where a file gives nothing (decision records 0103 and 0113). `compare.ts` compares two snapshots
with them: the components joined by key, their files by what they mean, and the references the analysis found on one
side only (decision record 0114). `rules.ts` is the table of what Salesforce does with what refers to a component that
is deleted, or to a field whose data type changes, and gives each result of an impact answer about such a change a
verdict (decision records 0107 and 0122). Access and coverage do not exist yet.

May import from: `core`, `sources`, `extraction`, `store`.

The order of the layers is `core`, `sources`, `extraction`, `store`, `engines`, `api`. A layer may import from
layers earlier in that list and never from later ones, nor from the engine entry point `src/index.ts`. The rule is
enforced by an ESLint rule and by dependency-cruiser, and `pnpm run check:boundaries` proves that both work. See
`CLAUDE.md` at the repository root.
