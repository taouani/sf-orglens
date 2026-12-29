# `store` layer

The SQLite workspace database: driver, migrations, snapshots, components and references.

May import from: `core`, `sources`, `extraction`.

| File                       | What it holds                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `driver.ts`                | The driver port: the small part of a SQLite binding the store uses                   |
| `node-sqlite.ts`           | The default driver, on the SQLite built into Node.js                                 |
| `better-sqlite3.ts`        | The fallback driver, loaded only when asked for                                      |
| `open.ts`                  | `openStore`: the open sequence, write transactions, the "another writer" error       |
| `migrate.ts`, `migrations` | The migration runner and the numbered migrations                                     |
| `blobs.ts`                 | File contents, stored once per distinct content                                      |
| `snapshots.ts`             | Sources, snapshots, their files as a `SourceTree`, coverage per type and issues      |
| `journal.ts`               | The journal of a snapshot of an org: what it listed, and the chunks it reads         |
| `analysis.ts`              | `writeAnalysis`: the components and references of a snapshot, coverage per origin    |
|                            | and the number of analysed components per type                                       |
| `graph.ts`                 | `SnapshotGraph`: the one interface an engine reads components and references through |
| `contents.ts`              | What a comparison reads of a snapshot: the blob of each file, whether it was         |
|                            | analysed, each component with its version, and the references of the versions        |
|                            | it asks for, by their ends, kind and `op`                                            |
| `resolution.ts`            | What an analysis resolved the files of a snapshot into, which a comparison reads     |
| `removal.ts`               | Deletes snapshots and what no snapshot uses any more                                 |
| `probe.ts`                 | What the SQLite build at hand can do                                                 |

Decision records: [0025](../../../../docs/adr/0025-sqlite-driver.md) for the drivers,
[0026](../../../../docs/adr/0026-workspace-database.md) for the database,
[0032](../../../../docs/adr/0032-reading-an-org.md) for the journal,
[0040](../../../../docs/adr/0040-components-and-references-in-the-database.md) for components and references and
[0250](../../../../docs/adr/0250-a-command-deletes-snapshots.md) for the delete.

The order of the layers is `core`, `sources`, `extraction`, `store`, `engines`, `api`. A layer may import from
layers earlier in that list and never from later ones, nor from the engine entry point `src/index.ts`. The rule is
enforced by an ESLint rule and by dependency-cruiser, and `pnpm run check:boundaries` proves that both work. See
`CLAUDE.md` at the repository root.
