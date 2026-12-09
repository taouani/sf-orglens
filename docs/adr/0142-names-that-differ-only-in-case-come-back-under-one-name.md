# 0142. Names that differ only in case come back under one name

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)

## Context

Record [0138](0138-components-that-come-back-under-one-name-are-retrieved-apart.md) retrieves apart two components the
org lists that come back under one name, and holds one of a package that comes back alone under such a name under the
name the org lists it with. It compared the names with their case, and listed as not done "two names that differ only
in the case of their letters, which Salesforce may hand out as one".

On 2026-12-09 a snapshot of the same large org of the maintainer's own choosing, taken with record 0138, showed that
Salesforce does so: an Aura bundle of a package whose short name differs from a bundle of the org's own only in the case
of its letters was asked for in one retrieve with it, and was not handed out. Salesforce compares the names of
components without their case. An org cannot hold two components of its own whose names differ only so, and a package
installed in it brings its own case.

## Decision

**Names that come back under one name are compared without case, as Salesforce compares them.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`planChunks` plans in turns the components whose short names are the same once folded** (`foldName` of
   `core/keys.ts`, which the keys of components use), so an own `Chip` and a package's `alpha__chip` are never in one
   chunk. The order within a name is that of record 0138: packages first by their listed names, the org's own one
   last.
2. **`heldUnderListedName` compares folded names** where it matches the name that came back against the names the
   retrieve asked for, the names that came back, the names Salesforce cannot find and the names the org lists. So a
   package's `alpha__chip` that comes back as `chip`, or in any other case, is held under its listed name where the org
   lists its own `Chip`. The listed names of a type are read once per retrieve and compared in the engine, since SQLite
   compares texts with their case.
3. **The name it is held under keeps the case the org lists it with**, and its files are renamed from the name as it
   came back, in the case of its files (`pathUnderName`).

## Consequences

- A component of a package whose name differs from another only in case comes back in a retrieve of its own and is
  held under its listed name. That is what the tests show with a mock org, which now hands out one of two paths that
  differ only in case. It is not verified on the large org yet: a snapshot of it with this change will show it.
- Each such name costs a place in a chunk of a later turn, as in record 0138.
- Not done: the rules of record [0047](0047-what-the-org-says-where-the-library-falls-short.md), by which a component
  that came back under a name without a row is taken for a listed one, still find the row of a name with its case. A
  component with parts, which keeps the short name by record 0138, point 5, and differs from the org's own only in case
  would come back under a key the org's own one has too. No such component was seen.
