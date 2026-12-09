---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Two components the org lists that come back under one name, such as Aura bundles of the same name in two packages, or
in a package and among the org's own, are no longer asked for in one retrieve, where Salesforce hands out the files of
only one of them. Each further one is retrieved in a chunk of its own turn, and a component of a package that comes
back alone under such a name is held under the name the org lists it with, with the prefix, and its files with it. The
note `RETRIEVED_WITHOUT_PREFIX` says so with `details.heldAs` `listed` (decision record 0138).
