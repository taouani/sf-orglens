# 0142. Names that differ only in case come back under one name

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0145](0145-own-components-whose-names-differ-only-in-case-share-a-retrieve.md), in point 1, as a choice of its author: the org's own components whose names differ only in case are asked for in one retrieve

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
2. **Only where the component of a package can be held under its listed name.** A type with parts, such as an object,
   a type that is never held (`NOT_HELD_TYPES` of `sources/chunks.ts`, a flow and the definition of one) and a name
   with a dot or a slash keep the name they come back under (record 0138, points 3 and 5). Two such components whose
   names differ only in case are still asked for in one retrieve, as before: apart, both would come back, and their
   files would be stored under two paths that differ only in case, for one key, which the analysis refuses
   (`KEY_COLLISION`). In one retrieve Salesforce hands out one of them, and the other is not handed out. Two that have
   the same name are retrieved apart as record 0138 says.
3. **`heldUnderListedName` compares folded names** where it matches the name that came back against the names the
   retrieve asked for, the names that came back, the names Salesforce cannot find and the names the org lists. So a
   package's `alpha__chip` that comes back as `chip`, or in any other case, is held under its listed name where the org
   lists its own `Chip`. The names the org lists are compared in the engine, folded as the keys are, which SQLite
   cannot do: the listed names of a type are read once per retrieve, and only for a type of which a component of a
   package came back without its prefix, into a map from the folded name each comes back under to the listed names.
4. **The name it is held under keeps the case the org lists it with**, and its files are renamed from the name as it
   came back, in the case of its files (`pathUnderName`, record 0138, point 4).

## Consequences

- A component of a package whose name differs from one of the org's own, or of another package, only in case comes
  back in a retrieve of its own and is held under its listed name, where record 0138 holds such a component. That is
  what the tests show with a mock org. It is not verified on the large org yet: a snapshot of it with this change will
  show it.
- Each such name costs a place in a chunk of a later turn, as in record 0138.
- A retrieve in which a component of a package came back without its prefix reads the listed names of its type once.
  Before, it asked the database one indexed question per such component.
- Not done: an object, a flow, the definition of a flow and a component with a dot or a slash in its name whose name
  differs from another only in case are asked for with it, and one of the two is not handed out, as before. The mock
  org of the tests hands out the last of the two, and nothing says which one Salesforce hands out. The rules of record
  [0047](0047-what-the-org-says-where-the-library-falls-short.md), by which a component that came back under a name
  without a row is taken for a listed one, still find the row of a name with its case.
