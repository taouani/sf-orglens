# 0138. Components that come back under one name are retrieved apart

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0142](0142-names-that-differ-only-in-case-come-back-under-one-name.md), in points 2 and 3, as a choice of its author: names are compared without case where a component of a package can be held under its listed name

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
2. **`planChunks` plans such components in turns.** Those of packages come first, by the order of the names, and the
   org's own one of the name last. The first is in the chunk its name puts it in, with every other component. The
   second of each name is in turn 1, the third in turn 2, and so on. The chunks of a turn come after all those of the
   turn before, and are filled up to the weight as any. So no chunk holds two components of one name, and halving a
   chunk that fails cannot put two together. Where a component of a package cannot be held under its listed name (points
   3 and 5), its files are stored under the short name, and the org's own one, which comes last, stores its files over
   them: the short name ends up holding the component the org lists under it. A refresh plans its chunks the same way
   before it drops what it takes over (record [0133](0133-what-a-refresh-takes-over.md)).
3. **A component that comes back under a name the retrieve did not ask for is held under its listed name**
   (`heldUnderListedName` of `store/journal.ts`) where the retrieve asked for exactly one listed name of its type that
   is that name behind the prefix of its package, the org states the prefix, that listed name did not come back
   itself, Salesforce did not remark that it cannot find it, and the org lists another component of the type that comes
   back under the same name: one of another package, or one of its own under that very name. That the org lists a
   component under the short name no longer keeps the component of the package from being taken: the retrieve did not
   ask for the short name, by point 2. Not held are a component whose name holds a dot or a slash, as a part and a
   component in a folder have, and a flow and the definition of a flow: the active version of a flow is asked for by
   its listed name and a number, which no org was seen to answer for a name with a prefix, and the definition comes
   back in the retrieve of the access components under the short name (records
   [0062](0062-the-active-version-of-a-flow-is-fetched-by-its-number.md) and
   [0128](0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md)). They keep the rules of records 0047
   and 0076.
4. **Its files are renamed with it** (`pathUnderName` of `sources/retrieved.ts`): a folder of the short name right
   below the folder of its type, such as that of a bundle, takes the listed name. So does the start of the name of a
   file right below the folder of the type where the short name is followed by a dot, and of a file right in the folder
   that took the listed name where it is followed by a dot or by `Controller`, `Helper` or `Renderer`, as Aura names the
   code of a bundle. Any other file keeps its name, also deeper in the folder, such as a file inside a static resource,
   so that what imports it still finds it. A component none of whose files would take the listed name keeps the short
   name. The Salesforce library reads the files as the component of the listed name. The row of the listed name is
   marked as retrieved without a name it came back as, as for any component that came back under its listed name.
5. **A component with parts keeps the short name.** Where another component that came back in the retrieve has a file
   in a folder that would take the listed name, as the fields of an object have, the component is not held: the name of
   a part starts with the name of its parent, and would have to change with it. Such a component is retrieved apart all
   the same, by point 2. Where two of them come back under one name the later retrieve stores its files over the
   earlier one, with `FILE_RETRIEVED_TWICE`, as before, and the one of the package stays not handed out, a warning of a
   package (record 0076). No component with parts, such as an object, was seen to come back without its prefix.
6. **A component of a package that no other component shares its short name with keeps the rules of records 0047 and
   0076**: the files of the snapshot keep the short name. That keeps every snapshot of an org without such names as it
   was, and the code of a package, which names its own components without the prefix, finds them as before.
7. **The note `RETRIEVED_WITHOUT_PREFIX` says so**, per retrieve and type, with `details.heldAs` `listed` and the
   names the snapshot holds the components under.

## Consequences

- Each component of such a name comes back, and the snapshot holds it under a name of its own. That is what the tests
  show with a mock org. It is not verified on the large org yet: a snapshot of it with this change will show it.
- The key of a component of a package depends on what else the org holds: it is the short name while no other
  component comes back under it, and the listed name once one does. Where a package is installed or removed between
  two snapshots, the comparison shows the component as removed under one name and added under the other.
- Each further component of a name costs a place in a chunk of a later turn. An org with few such names gets one or two
  more retrieves.
- What the analysis reads of a component held under its listed name is of that name: a reference to it by its short
  name from the code of its own package reaches the other component of that name, as the code of a package names its
  components without the prefix. Reading the names of a package within its package is not done.
- Not done: two names that differ only in the case of their letters, which Salesforce may hand out as one, are not
  retrieved apart; a component with a dot or a slash in its name, a flow, and one with parts keep the short name
  (points 3 and 5); a parent that only its parts are listed for is not planned in turns.
- The retrieve of the profiles and permission sets with every component they can give access to (record
  [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md)) is not planned in turns. Only what came
  back of the four types is kept from it, and no profile or permission set of a package was seen to come back without
  its prefix.
