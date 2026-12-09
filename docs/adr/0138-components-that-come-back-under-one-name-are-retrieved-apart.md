# 0138. Components that come back under one name are retrieved apart

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)

## Context

Record [0047](0047-what-the-org-says-where-the-library-falls-short.md) takes a component of a package that comes back
without the prefix of its package for the component the org listed with it, where exactly one listed name of the
retrieve can stand for it and the org lists nothing under the short name. The files of the snapshot keep the short
name, and record [0076](0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md) keeps the name that came
back with the row of the listed name. The chunks of a retrieve were filled in the order of the names, with no regard
to the names the components come back under.

On 2026-12-08 a snapshot of a large org of the maintainer's own choosing showed what that leaves out. Two packages each
held Aura bundles of the same names, and a package held bundles the org also held as its own. One retrieve asked for
the components of both, Salesforce handed out the files of each name once and remarked on the rest, and the snapshot:

- held the files of one of them under the short name, which another component the org lists could stand for;
- took none of the components of the packages for its listed name, since two listed names could stand for what came
  back, and recorded them as not handed out;
- stored a file in a later retrieve over the one an earlier retrieve held (`FILE_RETRIEVED_TWICE`).

The analysis then read the bundles of a package as the org's own, and the cross-check missed what the bundles that
were not handed out refer to.

## Decision

**Two components the org lists that come back under one name are never asked for in one retrieve. One of a package
that comes back alone under such a name is held under the name the org lists it with.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The name a component comes back under is its listed name without the prefix of its package**, where the org
   states that prefix for it and the name starts with it and two underscores (`shortNameOf` of `sources/chunks.ts`).
   Any other component comes back under its listed name. Only components of the types that are retrieved by their own
   names count, and only within one type.
2. **`planChunks` plans such components in turns.** The first of them, by the order of the names, is in the chunk its
   name puts it in, with every other component. The second of each name is in turn 1, the third in turn 2, and so on.
   The chunks of a turn come after all those of the turn before, and are filled up to the weight as any. So no chunk
   holds two components of one name, and halving a chunk that fails cannot put two together. A refresh plans its
   chunks the same way before it drops what it takes over (record
   [0133](0133-what-a-refresh-takes-over.md)).
3. **A component that comes back under a name the retrieve did not ask for is held under its listed name**
   (`heldUnderListedName` of `store/journal.ts`) where the retrieve asked for exactly one listed name of its type that
   is that name behind the prefix of its package, the org states the prefix, that listed name did not come back
   itself, Salesforce did not remark that it cannot find it, and the org lists another component of the type that comes
   back under the same name: one of another package, or one of its own under that very name. That the org lists a
   component under the short name no longer keeps the component of the package from being taken: the retrieve did not
   ask for the short name, by point 2.
4. **Its files are renamed with it** (`pathUnderName` of `sources/retrieved.ts`): a folder of the short name, such as
   that of a bundle, takes the listed name, and so does the start of the name of a file where the short name is
   followed by a dot, or, in a folder that took the listed name, by `Controller`, `Helper` or `Renderer`, as Aura names
   the code of a bundle. Any other file keeps its name, so that what imports it still finds it. The Salesforce library
   reads the files as the component of the listed name. The row of the listed name is marked as retrieved without a
   name it came back as, as for any component that came back under its listed name.
5. **A component with parts keeps the short name.** The name of a part starts with the name of its parent, and would
   have to change with it. Such a component is retrieved apart all the same, by point 2, and where two of them come
   back under one name the later retrieve stores its files over the earlier one, with `FILE_RETRIEVED_TWICE`, as
   before. No component with parts, such as an object, was seen to come back without its prefix.
6. **A component of a package that no other component shares its short name with keeps the rules of records 0047 and
   0076**: the files of the snapshot keep the short name. That keeps every snapshot of an org without such names as it
   was, and the code of a package, which names its own components without the prefix, finds them as before.
7. **The note `RETRIEVED_WITHOUT_PREFIX` says so**, per retrieve and type, with `details.heldAs` `listed` and the
   names the snapshot holds the components under.

## Consequences

- Each component of such a name comes back, and the snapshot holds it under a name of its own. A snapshot of the
  large org no longer misses the bundles of the packages, nor holds the files of one package under the name of another
  component.
- Each further component of a name costs a place in a chunk of a later turn. An org with few such names gets one or two
  more retrieves.
- What the analysis reads of a component held under its listed name is of that name: a reference to it by its short
  name from the code of its own package reaches the other component of that name, as the code of a package names its
  components without the prefix. Reading the names of a package within its package is not done.
- The retrieve of the profiles and permission sets with every component they can give access to (record
  [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md)) is not planned in turns. Only what came
  back of the four types is kept from it, and no profile or permission set of a package was seen to come back without
  its prefix.
